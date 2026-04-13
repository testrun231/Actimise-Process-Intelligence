export interface TraceabilityChain {
  recommendation: {
    id: number;
    title: string;
    category: string | null;
    priority: string | null;
    expectedBenefit: string | null;
    expectedKpiEffect: string | null;
  };
  rootCause: {
    id: number;
    title: string;
    severity: string | null;
    impactedKpi: string | null;
    expectedKpiEffect: string | null;
    confidenceLevel: string | null;
  } | null;
  evidenceIds: number[];
  linkedSops: {
    id: number;
    stepName: string;
    traceabilityStatus: "full" | "partial" | "none" | null;
  }[];
  kpiEffect: string | null;
  traceabilityStatus: "full" | "partial" | "none";
  traceabilitySummary: string;
}
