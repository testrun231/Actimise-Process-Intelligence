export type TobeGraphEdgeDraft = {
  fromSourceStepId: string;
  toSourceStepId: string;
  label: string | null;
  condition: string | null;
  pathType: string;
  edgeType: string;
  confidence: number | null;
  evidenceStatus: string;
  linkedSourceIds: string[];
  sourceGatewayId: string | null;
  sourceLoopId: string | null;
  notes: string | null;
};

export type TobeGraphPackage = {
  steps: any[];
  edges: TobeGraphEdgeDraft[];
  repairedBranchSteps: boolean;
  usedStructuredGraph: boolean;
};

function normaliseKey(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function slug(value: unknown): string {
  const key = normaliseKey(value).replace(/\s+/g, "_");
  return key || "step";
}

function stepText(step: any): string {
  return [
    step?.stepName,
    step?.description,
    step?.pathType,
    step?.pathLabel,
    step?.exceptions,
    step?.improvementNote,
  ].filter(Boolean).join(" ").toLowerCase();
}

export function getTobeStepKey(step: any, index = 0): string {
  const explicit = step?.stepKey ?? step?.sourceStepId ?? step?.idKey ?? step?.key;
  if (explicit != null && String(explicit).trim()) return String(explicit).trim();
  return `tobe_${index + 1}_${slug(step?.stepName)}`;
}

export function classifyTobePath(step: any): string {
  const txt = stepText(step);
  const pathType = String(step?.pathType ?? "").toLowerCase();

  if (pathType.includes("drop") || txt.includes("drop") || txt.includes("abandon") || txt.includes("non response") || txt.includes("no response")) {
    return "dropoff";
  }
  if (pathType.includes("rework") || step?.isRework === true || txt.includes("rework") || txt.includes("resubmit") || txt.includes("recheck")) {
    return "rework";
  }
  if (pathType.includes("escal") || txt.includes("escalat") || txt.includes("edd") || txt.includes("enhanced due diligence") || txt.includes("senior") || txt.includes("ceo")) {
    return "escalation";
  }
  if (pathType.includes("exception") || pathType.includes("wait") || txt.includes("missing") || txt.includes("exception") || txt.includes("chase") || txt.includes("reject")) {
    return "exception";
  }
  if (pathType.includes("handoff")) return "handoff";
  return "main";
}

function isDecisionStep(step: any): boolean {
  const stepType = String(step?.stepType ?? "").toLowerCase();
  const bpmnType = String(step?.bpmnElementType ?? "").toLowerCase();
  const name = String(step?.stepName ?? "").toLowerCase();
  return (
    stepType === "decision" ||
    bpmnType.includes("gateway") ||
    Boolean(step?.branchLabels) ||
    /\b(assess|route|decide|determine|check|approve)\b/.test(name)
  );
}

function readBranchLabel(step: any, key: "primary" | "alternate", fallback: string): string {
  const labels = step?.branchLabels;
  if (labels && typeof labels === "object" && !Array.isArray(labels)) {
    const value = (labels as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return fallback;
}

function hasBranchSignals(steps: any[]): boolean {
  return steps.some((step) => {
    const txt = stepText(step);
    return /exception|rework|drop|missing|reject|edd|escalat|chase|waiting|no response/.test(txt);
  });
}

function hasBranchPathSteps(steps: any[]): boolean {
  return steps.some((step) => {
    const path = classifyTobePath(step);
    return path !== "main" && path !== "handoff";
  });
}

function firstBranchDecision(steps: any[]): any | null {
  return (
    steps.find((step) => isDecisionStep(step) && /exception|rework|drop|missing|reject|edd|escalat|outcome|complete/.test(stepText(step))) ??
    steps.find(isDecisionStep) ??
    null
  );
}

function makeBranchStep(base: any, partial: any, index: number) {
  const parentKey = getTobeStepKey(base, index);
  return {
    stepKey: `${parentKey}_${slug(partial.pathType)}_${slug(partial.pathLabel ?? partial.stepName)}`,
    stepName: partial.stepName,
    stepType: "task",
    ownerRole: partial.ownerRole ?? base?.ownerRole ?? base?.swimlane ?? "Process owner",
    swimlane: partial.swimlane ?? base?.swimlane ?? base?.ownerRole ?? "Process owner",
    systemTool: partial.systemTool ?? base?.systemTool ?? null,
    isExistingSystem: base?.isExistingSystem !== false,
    description: partial.description,
    improvementNote: partial.improvementNote,
    isAutomationCandidate: Boolean(base?.isAutomationCandidate),
    isValueAdd: partial.pathType !== "dropoff",
    pathType: partial.pathType,
    pathLabel: partial.pathLabel,
    parentGatewayKey: parentKey,
    terminatesPath: Boolean(partial.terminatesPath),
  };
}

function repairBranchSteps(steps: any[]): { steps: any[]; repaired: boolean } {
  if (!hasBranchSignals(steps) || hasBranchPathSteps(steps)) return { steps, repaired: false };
  const decision = firstBranchDecision(steps);
  if (!decision) return { steps, repaired: false };

  const decisionIndex = steps.indexOf(decision);
  const text = steps.map(stepText).join(" ");
  const branchDefs: any[] = [];

  if (/missing|reject|exception|chase|waiting|rework/.test(text)) {
    branchDefs.push(makeBranchStep(decision, {
      stepName: /missing|document|ubo/.test(text) ? "Request corrected information" : "Resolve exception case",
      pathType: "exception",
      pathLabel: "Exception",
      description: "Handle cases that cannot continue down the standard route because information, evidence, or acceptance criteria are not yet complete.",
      improvementNote: "Keeps exception work visible as a managed path instead of allowing it to distort the main process flow.",
    }, decisionIndex));
  }

  if (/rework|resubmit|recheck|reject/.test(text)) {
    branchDefs.push(makeBranchStep(decision, {
      stepName: "Rework and resubmit case",
      pathType: "rework",
      pathLabel: "Rework required",
      description: "Return the case to the correct upstream check after the issue has been corrected, with the reason for rework recorded.",
      improvementNote: "Makes the rework loop explicit so repeat failures can be measured and reduced.",
    }, decisionIndex));
  }

  if (/edd|escalat|senior|ceo|high risk|ubo/.test(text)) {
    branchDefs.push(makeBranchStep(decision, {
      stepName: "Complete escalation review",
      pathType: "escalation",
      pathLabel: "Escalation / EDD",
      description: "Route higher-risk or enhanced-review cases to the accountable reviewer before the case rejoins the approval route.",
      improvementNote: "Separates enhanced review from routine cases while keeping governance visible.",
    }, decisionIndex));
  }

  if (/drop|abandon|no response|non response/.test(text)) {
    branchDefs.push(makeBranchStep(decision, {
      stepName: "Close drop-off case",
      pathType: "dropoff",
      pathLabel: "Drop-off",
      description: "Close or suspend cases where the client does not respond or the case is formally abandoned, and record the reason.",
      improvementNote: "Makes drop-off a clear terminal outcome instead of leaving cases open indefinitely.",
      terminatesPath: true,
    }, decisionIndex));
  }

  if (branchDefs.length === 0) return { steps, repaired: false };

  const insertAt = Math.min(steps.length - 1, decisionIndex + 1);
  return {
    steps: [
      ...steps.slice(0, insertAt),
      ...branchDefs,
      ...steps.slice(insertAt),
    ],
    repaired: true,
  };
}

function buildStepLookup(steps: any[]): Map<string, string> {
  const lookup = new Map<string, string>();
  steps.forEach((step, index) => {
    const key = getTobeStepKey(step, index);
    lookup.set(normaliseKey(key), key);
    lookup.set(normaliseKey(step?.stepName), key);
  });
  return lookup;
}

function resolveEdgeEndpoint(raw: unknown, lookup: Map<string, string>): string | null {
  if (raw == null) return null;
  const direct = String(raw).trim();
  if (!direct) return null;
  return lookup.get(normaliseKey(direct)) ?? direct;
}

function normaliseProvidedEdges(rawEdges: any[], steps: any[]): TobeGraphEdgeDraft[] {
  const lookup = buildStepLookup(steps);
  const result: TobeGraphEdgeDraft[] = [];
  for (const edge of rawEdges ?? []) {
    const from = resolveEdgeEndpoint(
      edge?.fromSourceStepId ?? edge?.fromStepKey ?? edge?.fromKey ?? edge?.from ?? edge?.source ?? edge?.sourceStep ?? edge?.fromStepName,
      lookup,
    );
    const to = resolveEdgeEndpoint(
      edge?.toSourceStepId ?? edge?.toStepKey ?? edge?.toKey ?? edge?.to ?? edge?.target ?? edge?.targetStep ?? edge?.toStepName,
      lookup,
    );
    if (!from || !to || from === to) continue;
    result.push({
      fromSourceStepId: from,
      toSourceStepId: to,
      label: edge?.label ?? null,
      condition: edge?.condition ?? edge?.label ?? null,
      pathType: edge?.pathType ?? "main",
      edgeType: edge?.edgeType ?? "sequence",
      confidence: Number.isFinite(Number(edge?.confidence)) ? Number(edge.confidence) : 0.82,
      evidenceStatus: edge?.evidenceStatus ?? "inferred",
      linkedSourceIds: Array.isArray(edge?.linkedSourceIds) ? edge.linkedSourceIds.map(String) : [],
      sourceGatewayId: edge?.sourceGatewayId ?? null,
      sourceLoopId: edge?.sourceLoopId ?? null,
      notes: edge?.notes ?? "Generated as part of the TO-BE process design graph.",
    });
  }
  return result;
}

function addEdge(edges: TobeGraphEdgeDraft[], seen: Set<string>, edge: TobeGraphEdgeDraft) {
  if (!edge.fromSourceStepId || !edge.toSourceStepId || edge.fromSourceStepId === edge.toSourceStepId) return;
  const key = `${edge.fromSourceStepId}|${edge.toSourceStepId}|${edge.label ?? ""}|${edge.pathType}|${edge.edgeType}`;
  if (seen.has(key)) return;
  seen.add(key);
  edges.push(edge);
}

function makeEdge(from: string, to: string, overrides: Partial<TobeGraphEdgeDraft> = {}): TobeGraphEdgeDraft {
  return {
    fromSourceStepId: from,
    toSourceStepId: to,
    label: overrides.label ?? null,
    condition: overrides.condition ?? overrides.label ?? null,
    pathType: overrides.pathType ?? "main",
    edgeType: overrides.edgeType ?? "sequence",
    confidence: overrides.confidence ?? 0.78,
    evidenceStatus: overrides.evidenceStatus ?? "inferred",
    linkedSourceIds: overrides.linkedSourceIds ?? [],
    sourceGatewayId: overrides.sourceGatewayId ?? null,
    sourceLoopId: overrides.sourceLoopId ?? null,
    notes: overrides.notes ?? "Inferred TO-BE graph edge from future-state step metadata.",
  };
}

function findNextMainStep(steps: any[], fromIndex: number): any | null {
  for (let i = fromIndex + 1; i < steps.length; i += 1) {
    const step = steps[i];
    const path = classifyTobePath(step);
    if (path === "main" || path === "handoff") return step;
  }
  return null;
}

function findPreviousMainControl(steps: any[], fromIndex: number): any | null {
  for (let i = fromIndex - 1; i >= 0; i -= 1) {
    const step = steps[i];
    const path = classifyTobePath(step);
    if ((path === "main" || path === "handoff") && (isDecisionStep(step) || /validate|check|assess|review|complete/.test(stepText(step)))) {
      return step;
    }
  }
  return steps.find((step) => classifyTobePath(step) === "main") ?? null;
}

function inferredEdgesFromSteps(steps: any[]): TobeGraphEdgeDraft[] {
  const edges: TobeGraphEdgeDraft[] = [];
  const seen = new Set<string>();
  const keyFor = (step: any) => getTobeStepKey(step, steps.indexOf(step));
  const mainSteps = steps.filter((step) => {
    const path = classifyTobePath(step);
    return path === "main" || path === "handoff";
  });

  for (let i = 0; i < mainSteps.length - 1; i += 1) {
    const current = mainSteps[i];
    const next = mainSteps[i + 1];
    const currentPath = classifyTobePath(current);
    addEdge(edges, seen, makeEdge(keyFor(current), keyFor(next), {
      label: i === 0 ? "Start" : null,
      pathType: currentPath === "handoff" ? "handoff" : "main",
      edgeType: currentPath === "handoff" ? "handoff" : "sequence",
    }));
  }

  const decisions = steps.filter(isDecisionStep);
  const branchSteps = steps.filter((step) => {
    const path = classifyTobePath(step);
    return path !== "main" && path !== "handoff";
  });

  const groups = new Map<string, any[]>();
  for (const step of branchSteps) {
    const idx = steps.indexOf(step);
    const parentKey = step.parentGatewayKey ?? step.parentGatewayStepKey ?? step.sourceGatewayId;
    const parentDecision = parentKey
      ? decisions.find((candidate) => getTobeStepKey(candidate, steps.indexOf(candidate)) === parentKey)
      : [...decisions].reverse().find((candidate) => steps.indexOf(candidate) < idx) ?? decisions[0];
    if (!parentDecision) continue;
    const decisionKey = keyFor(parentDecision);
    const path = classifyTobePath(step);
    const label = String(step.pathLabel ?? path);
    const groupKey = `${decisionKey}|${path}|${normaliseKey(label)}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey)!.push(step);
  }

  for (const [groupKey, groupStepsRaw] of groups) {
    const [decisionKey] = groupKey.split("|");
    const decision = decisions.find((step) => keyFor(step) === decisionKey);
    if (!decision) continue;
    const groupSteps = [...groupStepsRaw].sort((a, b) => steps.indexOf(a) - steps.indexOf(b));
    const first = groupSteps[0];
    const firstPath = classifyTobePath(first);
    const firstLabel = first.pathLabel ?? (
      firstPath === "dropoff" ? "Drop-off" :
      firstPath === "escalation" ? "Escalation / EDD" :
      firstPath === "rework" ? "Rework required" :
      "Exception"
    );

    addEdge(edges, seen, makeEdge(decisionKey, keyFor(first), {
      label: firstLabel,
      condition: firstLabel,
      pathType: firstPath,
      edgeType: firstPath === "dropoff" ? "termination" : firstPath === "escalation" ? "escalation" : "decision_path",
      sourceGatewayId: decisionKey,
      notes: "Inferred TO-BE branch from decision/gateway metadata.",
    }));

    for (let i = 0; i < groupSteps.length - 1; i += 1) {
      const current = groupSteps[i];
      const next = groupSteps[i + 1];
      const nextPath = classifyTobePath(next);
      addEdge(edges, seen, makeEdge(keyFor(current), keyFor(next), {
        pathType: nextPath,
        edgeType: nextPath === "dropoff" ? "termination" : "sequence",
      }));
    }

    const last = groupSteps[groupSteps.length - 1];
    const lastPath = classifyTobePath(last);
    if (lastPath === "dropoff" || last.terminatesPath === true) continue;

    if (lastPath === "rework" || lastPath === "exception") {
      const rejoin = findPreviousMainControl(steps, steps.indexOf(last)) ?? decision;
      addEdge(edges, seen, makeEdge(keyFor(last), keyFor(rejoin), {
        label: lastPath === "rework" ? "Recheck" : "Return when corrected",
        condition: lastPath === "rework" ? "Correction completed" : "Exception resolved",
        pathType: lastPath === "rework" ? "rework" : "exception",
        edgeType: "loop_back",
        sourceLoopId: keyFor(last),
        notes: "Inferred controlled loop-back for exception/rework handling.",
      }));
      continue;
    }

    const rejoin = findNextMainStep(steps, steps.indexOf(decision));
    if (rejoin) {
      addEdge(edges, seen, makeEdge(keyFor(last), keyFor(rejoin), {
        label: "Cleared",
        condition: "Escalation complete",
        pathType: lastPath,
        edgeType: lastPath === "escalation" ? "escalation" : "sequence",
      }));
    }
  }

  for (const decision of decisions) {
    const nextMain = findNextMainStep(steps, steps.indexOf(decision));
    if (!nextMain) continue;
    addEdge(edges, seen, makeEdge(keyFor(decision), keyFor(nextMain), {
      label: readBranchLabel(decision, "primary", "Standard path"),
      condition: readBranchLabel(decision, "primary", "Standard path"),
      pathType: "main",
      edgeType: "decision_path",
      sourceGatewayId: keyFor(decision),
      notes: "Inferred TO-BE standard path from decision/gateway metadata.",
    }));
  }

  return edges;
}

export function normaliseTobeGraphPackage(raw: unknown): TobeGraphPackage {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as any : { steps: raw };
  const rawSteps = Array.isArray(source.steps)
    ? source.steps
    : Array.isArray(source.tobeSteps)
      ? source.tobeSteps
      : Array.isArray(source.nodes)
        ? source.nodes
        : Array.isArray(raw)
          ? raw
          : [];

  const keyedSteps = rawSteps.map((step: any, index: number) => ({
    ...step,
    stepKey: getTobeStepKey(step, index),
    sourceStepId: step?.sourceStepId ?? getTobeStepKey(step, index),
  }));
  const repaired = repairBranchSteps(keyedSteps);
  const structuredEdges = normaliseProvidedEdges(
    source.edges ?? source.graphEdges ?? source.processEdges ?? [],
    repaired.steps,
  );
  const inferredEdges = inferredEdgesFromSteps(repaired.steps);
  const allEdges: TobeGraphEdgeDraft[] = [];
  const seen = new Set<string>();
  for (const edge of [...structuredEdges, ...inferredEdges]) addEdge(allEdges, seen, edge);

  return {
    steps: repaired.steps,
    edges: allEdges,
    repairedBranchSteps: repaired.repaired,
    usedStructuredGraph: structuredEdges.length > 0,
  };
}
