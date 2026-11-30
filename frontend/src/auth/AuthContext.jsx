import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { getSession, setSession, subscribeSession, tokenExpiresAt } from './session.js';
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const session = useSyncExternalStore(subscribeSession, getSession, () => null);
  useEffect(() => {
    if (!session) return;
    const check = () => { if (tokenExpiresAt(session.access_token) <= Date.now()) setSession(null); };
    const timer = setTimeout(check, Math.max(0, tokenExpiresAt(session.access_token) - Date.now()));
    window.addEventListener('focus', check);
    return () => { clearTimeout(timer); window.removeEventListener('focus', check); };
  }, [session]);
  return <AuthContext.Provider value={{ user: session?.user || null, token: session?.access_token || null, signIn: setSession, signOut: () => setSession(null) }}>{children}</AuthContext.Provider>;
}
export function useAuth() { return useContext(AuthContext); }
