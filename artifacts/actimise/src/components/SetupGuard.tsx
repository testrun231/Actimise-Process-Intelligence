import { useState, useEffect } from "react";
import { apiUrl } from "@/lib/api";

type SetupStatus =
  | { state: "loading" }
  | { state: "ready" }
  | { state: "unreachable" }
  | { state: "needs_setup"; missing: string[]; hasAdmin: boolean; dbConnected: boolean };

const REQUIRED_LABELS: Record<string, { label: string; instructions: string }> = {
  DATABASE_URL: {
    label: "PostgreSQL database",
    instructions: "Tools → Database → Create a PostgreSQL database (Replit adds this automatically)",
  },
  SESSION_SECRET: {
    label: "SESSION_SECRET",
    instructions: "Padlock icon → Secrets → add SESSION_SECRET with a 64-char random hex value",
  },
  ENCRYPTION_KEY: {
    label: "ENCRYPTION_KEY",
    instructions: "Padlock icon → Secrets → add ENCRYPTION_KEY with a 64-char random hex value",
  },
};

export function SetupGuard({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SetupStatus>({ state: "loading" });

  async function checkStatus() {
    setStatus({ state: "loading" });
    try {
      const res = await fetch(apiUrl("/setup-status"), { credentials: "include" });
      if (res.status === 404) {
        setStatus({ state: "ready" });
        return;
      }
      const data = await res.json();
      if (data.ready) {
        setStatus({ state: "ready" });
      } else {
        setStatus({
          state: "needs_setup",
          missing: data.missing ?? [],
          hasAdmin: data.hasAdmin ?? false,
          dbConnected: data.dbConnected ?? false,
        });
      }
    } catch {
      setStatus({ state: "unreachable" });
    }
  }

  useEffect(() => { checkStatus(); }, []);

  if (status.state === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-slate-300 border-t-slate-700 rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate-600 text-sm">Setting up your environment — please wait</p>
        </div>
      </div>
    );
  }

  if (status.state === "unreachable") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="max-w-md w-full mx-4 bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center">
          <div className="w-12 h-12 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-amber-600 text-xl">⚠</span>
          </div>
          <h1 className="text-lg font-semibold text-slate-900 mb-2">API server unreachable</h1>
          <p className="text-slate-500 text-sm mb-6">
            The API server is starting up or has not been configured yet. If this persists,
            run the setup script in the Replit Shell.
          </p>
          <div className="bg-slate-50 rounded-lg p-4 text-left mb-6">
            <p className="text-xs font-mono text-slate-700">
              pnpm --filter @workspace/scripts run setup
            </p>
          </div>
          <button
            onClick={checkStatus}
            className="w-full bg-slate-900 text-white text-sm font-medium py-2.5 px-4 rounded-lg hover:bg-slate-700 transition-colors"
          >
            Check Again
          </button>
        </div>
      </div>
    );
  }

  if (status.state === "needs_setup") {
    const { missing, hasAdmin, dbConnected } = status;
    const needsSecrets = missing.length > 0;
    const needsDb = !dbConnected || missing.includes("DATABASE_URL");

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="max-w-lg w-full mx-4 bg-white rounded-xl shadow-sm border border-slate-200 p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center flex-shrink-0">
              <span className="text-white font-bold text-sm">A</span>
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Actimise Setup Required</h1>
              <p className="text-slate-500 text-sm">Complete the steps below to get started</p>
            </div>
          </div>

          <div className="space-y-3 mb-6">
            <div className={`flex items-start gap-3 p-3 rounded-lg border ${dbConnected ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
              <span className={`mt-0.5 text-sm ${dbConnected ? "text-green-600" : "text-red-500"}`}>
                {dbConnected ? "✓" : "✗"}
              </span>
              <div>
                <p className={`text-sm font-medium ${dbConnected ? "text-green-800" : "text-red-800"}`}>
                  PostgreSQL database
                </p>
                {!dbConnected && (
                  <p className="text-xs text-red-600 mt-0.5">
                    Tools → Database → Create a PostgreSQL database
                  </p>
                )}
              </div>
            </div>

            {(["SESSION_SECRET", "ENCRYPTION_KEY"] as const).map(key => {
              const isMissing = missing.includes(key);
              const info = REQUIRED_LABELS[key];
              return (
                <div key={key} className={`flex items-start gap-3 p-3 rounded-lg border ${!isMissing ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
                  <span className={`mt-0.5 text-sm ${!isMissing ? "text-green-600" : "text-red-500"}`}>
                    {!isMissing ? "✓" : "✗"}
                  </span>
                  <div>
                    <p className={`text-sm font-medium font-mono ${!isMissing ? "text-green-800" : "text-red-800"}`}>
                      {info.label}
                    </p>
                    {isMissing && (
                      <p className="text-xs text-red-600 mt-0.5">{info.instructions}</p>
                    )}
                  </div>
                </div>
              );
            })}

            <div className={`flex items-start gap-3 p-3 rounded-lg border ${hasAdmin ? "border-green-200 bg-green-50" : "border-slate-200 bg-slate-50"}`}>
              <span className={`mt-0.5 text-sm ${hasAdmin ? "text-green-600" : "text-slate-400"}`}>
                {hasAdmin ? "✓" : "○"}
              </span>
              <div>
                <p className={`text-sm font-medium ${hasAdmin ? "text-green-800" : "text-slate-600"}`}>
                  Admin account
                </p>
                {!hasAdmin && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Created automatically by the setup script
                  </p>
                )}
              </div>
            </div>
          </div>

          {needsSecrets && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
              <p className="text-sm font-medium text-blue-900 mb-2">Quick setup</p>
              <p className="text-xs text-blue-700 mb-2">Run in the Replit Shell to generate all secrets automatically:</p>
              <p className="text-xs font-mono bg-white border border-blue-200 rounded px-3 py-2 text-blue-900">
                pnpm --filter @workspace/scripts run setup
              </p>
            </div>
          )}

          {needsSecrets && !needsDb && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-4 text-xs text-slate-600 space-y-1">
              <p className="font-medium text-slate-700">Then copy the generated values into Replit Secrets:</p>
              <p>1. Click the <strong>padlock icon</strong> in the left sidebar</p>
              <p>2. Click <strong>Secrets</strong></p>
              <p>3. Add <strong>SESSION_SECRET</strong> and <strong>ENCRYPTION_KEY</strong></p>
              <p>4. Click <strong>Restart</strong> at the top of the page</p>
            </div>
          )}

          <button
            onClick={checkStatus}
            className="w-full bg-slate-900 text-white text-sm font-medium py-2.5 px-4 rounded-lg hover:bg-slate-700 transition-colors"
          >
            Check Again
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
