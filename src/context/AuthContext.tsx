import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, clearDriveAccessToken, db, googleProvider, testConnection } from '../lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_ROLES,
  emailToDocId,
  type ModuleId,
  type RoleId,
  type UndanganAkunDoc,
  type UserDoc,
} from '../types/kdmp';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserDoc | null;
  allowedMenus: ModuleId[];
  authReady: boolean;
  loadingAuth: boolean;
  authError: string | null;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  canAccess: (moduleId: ModuleId) => boolean;
  hasAnyRole: (roles: RoleId[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserDoc | null>(null);
  const [allowedMenus, setAllowedMenus] = useState<ModuleId[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const hydrateUserProfile = useCallback(async (user: User) => {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    const isBootstrappedAdmin =
      user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    let loadedProfile: UserDoc;

    if (!snap.exists()) {
      let initialRole: RoleId = isBootstrappedAdmin ? 'super_admin' : 'anggota';
      let inviteAnggotaId: string | undefined;
      let inviteKey: string | null = null;

      if (!isBootstrappedAdmin && user.email && user.emailVerified) {
        try {
          const candidateKey = emailToDocId(user.email);
          const inviteSnap = await getDoc(doc(db, 'undangan_akun', candidateKey));
          if (inviteSnap.exists()) {
            const invite = inviteSnap.data() as UndanganAkunDoc;
            if (invite.status === 'menunggu' && invite.email.toLowerCase() === user.email.toLowerCase()) {
              initialRole = invite.roleId;
              inviteAnggotaId = invite.anggotaId;
              inviteKey = candidateKey;
            }
          }
        } catch {
          // proceed with default anggota role
        }
      }

      const newDoc: UserDoc = {
        uid: user.uid,
        email: (user.email || 'user@kdmp.id').slice(0, 150),
        displayName: (user.displayName || user.email?.split('@')[0] || 'Pengguna KDMP').slice(0, 120),
        roleId: initialRole,
        ...(inviteAnggotaId ? { anggotaId: inviteAnggotaId } : {}),
        status: 'aktif',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, newDoc);

      if (inviteKey) {
        try {
          await updateDoc(doc(db, 'undangan_akun', inviteKey), {
            status: 'terdaftar',
            updatedAt: serverTimestamp(),
          });
        } catch {
          // non-fatal
        }
      }
      loadedProfile = { ...newDoc, id: user.uid };
    } else {
      const data = snap.data() as UserDoc;
      loadedProfile = {
        ...data,
        id: snap.id,
        roleId: isBootstrappedAdmin ? 'super_admin' : data.roleId,
      };
    }

    setProfile(loadedProfile);

    // Fetch dynamic role menus if available
    try {
      const roleSnap = await getDoc(doc(db, 'roles', loadedProfile.roleId));
      if (roleSnap.exists()) {
        const menus = (roleSnap.data()?.menus as ModuleId[]) || [];
        if (menus.length > 0) {
          setAllowedMenus(loadedProfile.roleId === 'super_admin' ? DEFAULT_ROLES.super_admin.menus : menus);
          return;
        }
      }
    } catch {
      // Fallback safely to built-in RBAC matrix
    }
    setAllowedMenus(DEFAULT_ROLES[loadedProfile.roleId].menus);
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      if (user) {
        try {
          await hydrateUserProfile(user);
        } catch (err) {
          console.error('Gagal memuat profil pengguna:', err);
          setAuthError('Gagal memuat profil akun dari database. Pastikan aturan keamanan Firebase aktif.');
        }
      } else {
        clearDriveAccessToken();
        setProfile(null);
        setAllowedMenus([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [hydrateUserProfile]);

  const loginWithGoogle = useCallback(async () => {
    setLoadingAuth(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      if (!message.includes('popup-closed-by-user')) {
        setAuthError(message);
      }
    } finally {
      setLoadingAuth(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    clearDriveAccessToken();
    setProfile(null);
    setAllowedMenus([]);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await hydrateUserProfile(firebaseUser);
    }
  }, [firebaseUser, hydrateUserProfile]);

  const canAccess = useCallback(
    (moduleId: ModuleId) => {
      if (!profile) return false;
      if (profile.roleId === 'super_admin') return true;
      return allowedMenus.includes(moduleId);
    },
    [allowedMenus, profile],
  );

  const hasAnyRole = useCallback(
    (roles: RoleId[]) => {
      if (!profile) return false;
      if (profile.roleId === 'super_admin') return true;
      return roles.includes(profile.roleId);
    },
    [profile],
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        allowedMenus,
        authReady,
        loadingAuth,
        authError,
        loginWithGoogle,
        logout,
        refreshProfile,
        canAccess,
        hasAnyRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return ctx;
}
