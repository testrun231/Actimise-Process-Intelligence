import { createContext, useContext } from "react";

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
