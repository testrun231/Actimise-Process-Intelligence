import React from "react";
import { Redirect, Route } from "wouter";
import { useAuth } from "@/hooks/use-auth";

function AuthLoadingSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-background">
      <div className="w-6 h-6 border-2 border-slate-300 border-t-slate-700 rounded-full animate-spin" />
    </div>
  );
}

export function ProtectedRoute({
  path,
  component: Component,
  allowedRoles,
}: {
  path: string;
  component: React.ComponentType<any>;
  allowedRoles?: string[];
}) {
  const { isAuthenticated, hydrating, user } = useAuth();

  return (
    <Route path={path}>
      {(params) => {
        // Wait for server-side session verification before making auth decisions.
        // This prevents stale localStorage from causing false redirects.
        if (hydrating) {
          return <AuthLoadingSpinner />;
        }

        if (!isAuthenticated) {
          if (path.startsWith("/console")) {
            return <Redirect to="/console/login" />;
          }
          if (path.startsWith("/portal")) {
            return <Redirect to="/portal/login" />;
          }
          return <Redirect to="/console/login" />;
        }

        if (allowedRoles && user && !allowedRoles.includes(user.role)) {
          if (user.role.startsWith("actimise_")) {
            return <Redirect to="/console" />;
          } else {
            return <Redirect to="/portal" />;
          }
        }

        return <Component params={params} />;
      }}
    </Route>
  );
}
