import React from "react";
import { Redirect, Route, Switch } from "wouter";
import { useAuth } from "@/hooks/use-auth";

export function ProtectedRoute({
  path,
  component: Component,
  allowedRoles,
}: {
  path: string;
  component: React.ComponentType<any>;
  allowedRoles?: string[];
}) {
  const { isAuthenticated, user } = useAuth();

  return (
    <Route path={path}>
      {(params) => {
        if (!isAuthenticated) {
          // Determine redirect based on path prefix
          if (path.startsWith("/console")) {
            return <Redirect to="/console/login" />;
          }
          if (path.startsWith("/portal")) {
            return <Redirect to="/portal/login" />;
          }
          return <Redirect to="/console/login" />;
        }

        if (allowedRoles && user && !allowedRoles.includes(user.role)) {
          // If logged in but wrong role, maybe redirect them to their respective home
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
