import { apiUrl } from "@/lib/api";
import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { User, setBaseUrl, setAuthTokenGetter } from "@workspace/api-client-react";

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  hydrating: boolean;
  login: (user: User) => void;
  logout: () => void;
  updateUser: (patch: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_BASE =
  (import.meta.env.VITE_PUBLIC_API_URL as string | undefined)?.replace(/\/$/, "") ??
  "";

setBaseUrl(API_BASE);
setAuthTokenGetter(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Optimistic initial state from localStorage so the UI doesn't flash empty.
  // This is treated as a cache only — not authoritative.
  const [user, setUser] = useState<User | null>(() => {
    try {
      const cached = localStorage.getItem("actimise_user");
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  // hydrating stays true until we get a real response from /auth/me
  const [hydrating, setHydrating] = useState(true);
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    fetch(apiUrl("/auth/me"), { credentials: "include" })
      .then(async (res) => {
        if (res.ok) {
          const freshUser: User = await res.json();
          localStorage.setItem("actimise_user", JSON.stringify(freshUser));
          setUser(freshUser);
        } else {
          // Session expired or invalid — clear stale cache and treat as logged out
          localStorage.removeItem("actimise_user");
          setUser(null);
        }
      })
      .catch(() => {
        // Network error: keep cached state (avoids flashing logout on transient failures)
      })
      .finally(() => {
        setHydrating(false);
      });
  }, []);

  const login = (newUser: User) => {
    localStorage.setItem("actimise_user", JSON.stringify(newUser));
    setUser(newUser);
  };

  const logout = () => {
    // Fire-and-forget — invalidates tokenVersion server-side and clears httpOnly cookie.
    // We don't wait for this; the local state is cleared immediately so the UI updates instantly.
    fetch(apiUrl("/auth/logout"), { method: "POST", credentials: "include" }).catch(() => {});
    localStorage.removeItem("actimise_user");
    setUser(null);
  };

  const updateUser = (patch: Partial<User>) => {
    setUser((prev: User | null) => {
      if (!prev) return prev;
      const updated = { ...prev, ...patch };
      localStorage.setItem("actimise_user", JSON.stringify(updated));
      return updated;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token: null,
        isAuthenticated: !!user,
        hydrating,
        login,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
