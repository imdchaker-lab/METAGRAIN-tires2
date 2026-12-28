import React, { createContext, useContext, useEffect, useState } from 'react';
import { db } from '../lib/dbClient';
import { UserProfile } from '../types';

export interface AuthUser {
  id: string;
  email: string;
  username?: string | null;
  user_metadata?: {
    name?: string;
    role?: string;
  };
}

interface AuthContextType {
  user: AuthUser | null;
  profile: UserProfile | null;
  loading: boolean;
  needsSetup: boolean;
  storeName: string | null;
  dbName: string | null;
  isAdmin: boolean;
  isTech: boolean;
  isMaintenanceManager: boolean;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  applyRestoredSession: (session: any, nextProfile?: UserProfile | null) => void;
  completeSetup: (payload: {
    session: any;
    profile: UserProfile;
    storeName: string;
    dbName: string;
  }) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [storeName, setStoreName] = useState<string | null>(null);
  const [dbName, setDbName] = useState<string | null>(null);

  const loadSessionProfile = async () => {
    const token = localStorage.getItem('auth_token');
    if (!token) {
      setUser(null);
      setProfile(null);
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/auth/me', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_session');
        setUser(null);
        setProfile(null);
        return;
      }

      const body = await res.json();
      if (body?.profile) {
        setProfile(body.profile as UserProfile);
        setUser({
          id: body.profile.uid,
          email: body.profile.email,
          user_metadata: {
            name: body.profile.name,
            role: body.profile.role,
          },
        });
      }
    } catch (error) {
      console.error('Error verifying local session:', error);
      setUser(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    let subscription: { unsubscribe: () => void } | null = null;

    const initialize = async () => {
      try {
        const statusRes = await fetch('/api/setup/status');
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          if (!isMounted) return;

          setNeedsSetup(Boolean(statusData.needsSetup));
          setStoreName(statusData.storeName || null);
          setDbName(statusData.dbName || null);

          if (statusData.needsSetup) {
            localStorage.removeItem('auth_token');
            localStorage.removeItem('auth_session');
            setUser(null);
            setProfile(null);
            setLoading(false);
          }
        }
      } catch (err) {
        console.error('Error checking setup status:', err);
      }

      if (!isMounted) return;

      const authSub = db.auth.onAuthStateChange((_event: string, session: any) => {
        if (!isMounted) return;
        if (session?.user) {
          setUser(session.user);
          loadSessionProfile();
        } else {
          setUser(null);
          setProfile(null);
          setLoading(false);
        }
      });

      subscription = authSub.data.subscription;
    };

    initialize();

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  const completeSetup = (payload: {
    session: any;
    profile: UserProfile;
    storeName: string;
    dbName: string;
  }) => {
    localStorage.setItem('auth_token', payload.session.access_token);
    localStorage.setItem('auth_session', JSON.stringify(payload.session));
    setNeedsSetup(false);
    setStoreName(payload.storeName);
    setDbName(payload.dbName);
    setUser(payload.session.user);
    setProfile(payload.profile);
    setLoading(false);
  };

  const signOutUser = async () => {
    await db.auth.signOut();
  };

  const refreshProfile = async () => {
    await loadSessionProfile();
  };

  const applyRestoredSession = (session: any, nextProfile?: UserProfile | null) => {
    if (session?.access_token) {
      localStorage.setItem('auth_token', session.access_token);
      localStorage.setItem('auth_session', JSON.stringify(session));
    }
    if (session?.user) {
      setUser(session.user);
    }
    if (nextProfile) {
      setProfile(nextProfile);
    }
  };

  const isAdmin = profile?.role === 'admin';

  const value: AuthContextType = {
    user,
    profile,
    loading,
    needsSetup,
    storeName,
    dbName,
    isAdmin,
    isTech:
      profile?.role === 'tech' ||
      profile?.role === 'admin' ||
      profile?.role === 'maintenance_manager',
    isMaintenanceManager: profile?.role === 'maintenance_manager',
    signOutUser,
    refreshProfile,
    applyRestoredSession,
    completeSetup,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
