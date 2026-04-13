import { createContext, useContext, useRef, useCallback, useState } from "react";

export type GenerationEntry = {
  key: string;
  phase: string;
  label: string;
};

export type GenerationContextValue = {
  active: GenerationEntry[];
  start: (key: string, phase: string, label: string) => void;
  finish: (key: string) => void;
  isActive: (key: string) => boolean;
  subscribe: (key: string, cb: () => void) => () => void;
};

export const GenerationContext = createContext<GenerationContextValue | null>(null);

export function useGeneration(): GenerationContextValue {
  const ctx = useContext(GenerationContext);
  if (!ctx) throw new Error("useGeneration must be used within a generation provider");
  return ctx;
}

export function GenerationProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<GenerationEntry[]>([]);
  const listenersRef = useRef<Map<string, Set<() => void>>>(new Map());

  const start = useCallback((key: string, phase: string, label: string) => {
    setActive(prev => prev.some(e => e.key === key) ? prev : [...prev, { key, phase, label }]);
  }, []);

  const finish = useCallback((key: string) => {
    setActive(prev => prev.filter(e => e.key !== key));
    const cbs = listenersRef.current.get(key);
    if (cbs) { cbs.forEach(cb => cb()); listenersRef.current.delete(key); }
  }, []);

  const isActive = useCallback((key: string) => {
    return active.some(e => e.key === key);
  }, [active]);

  const subscribe = useCallback((key: string, cb: () => void) => {
    if (!listenersRef.current.has(key)) listenersRef.current.set(key, new Set());
    listenersRef.current.get(key)!.add(cb);
    return () => { listenersRef.current.get(key)?.delete(cb); };
  }, []);

  return (
    <GenerationContext.Provider value={{ active, start, finish, isActive, subscribe }}>
      {children}
    </GenerationContext.Provider>
  );
}
