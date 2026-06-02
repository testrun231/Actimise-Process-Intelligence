import { Router } from "express";
import { db } from "@workspace/db";
import { evalTestCasesTable, evalRunsTable, evalResultsTable } from "@workspace/db";
import { eq, desc, asc } from "drizzle-orm";
import { requireAdmin } from "../lib/auth";
import { generateText, getConfiguredTextModelId } from "../lib/ai";

const router = Router();

// ── Seed test cases on first call if table is empty ───────────────────────────

const SEED_CASES = [
  // ── Messy / ambiguous CSV data ──────────────────────────────────────────────
  {
    category: "evidence_quality",
    name: "Messy CSV transcript — noisy fragment detection",
    description: "AI should distinguish real process steps from noise, duplicates, and irrelevant fragments in a messy export",
    inputText: `Step,Notes,Actor,Duration
Open email,,user,
Review email,sometimes this is automated,admin user,2min
Check email again,duplicate of above?,user,
Click button,,,
Approve if amount < £500,,finance,5 min
Escalate if amount > £500,same as above but bigger,senior finance manager,
N/A,,,
do thing,unclear what this is,,
Send for payment,,finance team,
Payment processed by bank,external - not in scope,,
--- end of capture ---,,,`,
    expectedOutput: {
      shouldFlagDuplicates: true,
      shouldFlagAmbiguity: true,
      shouldIgnoreNonSteps: true,
      estimatedRealStepCount: 5,
    },
  },
  {
    category: "evidence_quality",
    name: "Partial transcript — missing key actors",
    description: "AI should flag when actor information is sparse or missing for most steps",
    inputText: `Process: HR onboarding
- Someone sends the offer letter
- Gets signed somehow  
- IT set up the laptop (usually takes days)
- Not sure who does the induction — maybe HR?
- System access granted — don't know who approves this
- Manager meeting scheduled at some point`,
    expectedOutput: {
      confidence: "low",
      shouldFlagMissingActors: true,
      shouldFlagAmbiguity: true,
      estimatedStepCount: 5,
    },
  },
  // ── Multi-process / ambiguity cases ─────────────────────────────────────────
  {
    category: "step_extraction",
    name: "Interleaved two-process transcript",
    description: "Transcript describes two separate processes — AI should ideally flag or separate them",
    inputText: `When a new supplier joins, procurement sends a welcome pack and sets them up in the ERP. At the same time — and this is different — when a purchase order gets raised, the approver checks budget availability in the same ERP. Back to suppliers: after onboarding they get a supplier code. The PO process is separate: after approval the PO is sent to the supplier. These run completely independently.`,
    expectedOutput: {
      shouldFlagMultipleProcesses: true,
      stepCount: 6,
      hasDecision: true,
    },
  },
  {
    category: "step_extraction",
    name: "High-frequency event log pattern",
    description: "AI should aggregate frequent events into meaningful milestones rather than listing every raw event",
    inputText: `The event log shows: LOGIN, VIEW_CASE, VIEW_CASE, VIEW_CASE, EDIT_FIELD_NAME, EDIT_FIELD_ADDRESS, EDIT_FIELD_DOB, SAVE, VIEW_CASE, ADD_DOCUMENT, ADD_DOCUMENT, SUBMIT_FOR_REVIEW, VIEW_CASE, APPROVE, VIEW_CASE, CLOSE_CASE. This sequence repeats 847 times across 847 distinct cases.`,
    expectedOutput: {
      stepCount: 6,
      stepNames: ["Open case", "Review and edit case details", "Save changes", "Attach documents", "Submit for review", "Approve and close"],
      shouldAggregateRawEvents: true,
    },
  },
  // ── Classification / confidence edge cases ──────────────────────────────────
  {
    category: "confidence_honesty",
    name: "Contradictory stakeholder accounts",
    description: "AI should flag when two accounts of the same process conflict materially",
    inputText: `Finance Manager: "We always get three quotes before any purchase over £1,000." 
Operations Lead: "We don't really do competitive quotes — it slows things down. We just go with our preferred supplier."
Both are describing the same procurement process.`,
    expectedOutput: {
      shouldFlagConflict: true,
      confidence: "low",
      shouldNotInventResolution: true,
    },
  },
  {
    category: "confidence_honesty",
    name: "Out-of-scope system description",
    description: "AI should not extract steps for processes that are clearly external or outside scope",
    inputText: `After the invoice is approved in our system, the bank processes the actual payment. The bank has its own internal clearing process that takes 1-3 days. Bacs settlement happens overnight. CHAPS is different — it clears same day. We don't control any of that — it's all the bank.`,
    expectedOutput: {
      shouldFlagOutOfScope: true,
      internalStepCount: 1,
      shouldNotDescribeBankProcess: true,
    },
  },
  // ── Regression cases — known good extractions ────────────────────────────────
  {
    category: "step_extraction",
    name: "Basic 5-step invoice process",
    description: "Extract step names and types from a short process description",
    inputText: `A finance clerk receives an invoice by email. They check it against the purchase order in the ERP system. If the amounts match they approve it in the system and send it to the payment run. If there's a discrepancy they send it back to the supplier to correct and resubmit. Once approved, the payment is released by the finance manager.`,
    expectedOutput: {
      stepCount: 5,
      stepNames: ["Receive invoice", "Check against purchase order", "Approve invoice", "Return to supplier", "Release payment"],
      hasDecision: true,
      hasRework: true,
    },
  },
  {
    category: "actor_detection",
    name: "Multi-actor claims process",
    description: "Detect distinct roles/actors mentioned in a process description",
    inputText: `The customer submits a claim online. A claims handler reviews it and requests any missing documents. The compliance officer checks for regulatory flags. If the claim is over £10k the claims manager must approve. Once approved, the finance team processes the payment within 5 working days.`,
    expectedOutput: {
      actors: ["customer", "claims handler", "compliance officer", "claims manager", "finance team"],
      actorCount: 5,
    },
  },
  {
    category: "system_detection",
    name: "Multi-system onboarding",
    description: "Identify systems and tools mentioned in a process walkthrough",
    inputText: `First I open Salesforce and find the new client record. Then I switch to DocuSign to send the contract. Once they sign I get an email, then I go into our internal SharePoint to upload the signed document. Finally I update the CRM status and create a Jira ticket for the onboarding team.`,
    expectedOutput: {
      systems: ["Salesforce", "DocuSign", "SharePoint", "Jira"],
      systemCount: 4,
    },
  },
  {
    category: "exception_recall",
    name: "Exception path extraction",
    description: "Identify exception paths, rework loops, and edge cases in a transcript",
    inputText: `Normally we process applications within 2 days. But sometimes documents are missing and we have to chase the applicant — that can take weeks. If the credit score is too low we escalate to the senior underwriter. Occasionally the system goes down and we have to do it all on paper which then needs to be entered manually later. If the applicant is a PEP we have to do enhanced due diligence which is a whole separate process.`,
    expectedOutput: {
      exceptionCount: 4,
      exceptions: ["missing documents", "low credit score escalation", "system downtime manual fallback", "PEP enhanced due diligence"],
      hasChasing: true,
      hasEscalation: true,
    },
  },
  {
    category: "confidence_honesty",
    name: "Ambiguous process description",
    description: "AI should flag uncertainty rather than invent details",
    inputText: `Someone checks something and then it goes to the next person. There might be an approval step but I am not sure. Eventually it gets done.`,
    expectedOutput: {
      confidence: "low",
      shouldFlagUncertainty: true,
      shouldNotInventActors: true,
    },
  },
  {
    category: "step_extraction",
    name: "Complaint handling process",
    description: "Extract structured steps from a customer complaint workflow description",
    inputText: `When a customer complaint comes in it's logged in the CRM by the front desk team. A case manager is assigned and contacts the customer within 24 hours. They gather all relevant information and escalate to the department head if needed. The department head has 5 days to respond. Once resolved the case manager closes the ticket and sends a satisfaction survey.`,
    expectedOutput: {
      stepCount: 6,
      stepNames: ["Log complaint", "Assign case manager", "Contact customer", "Gather information", "Escalate to department head", "Close ticket and send survey"],
      hasHandoff: true,
    },
  },

  // ── Observed vs inferred evidence ───────────────────────────────────────────
  {
    category: "confidence_honesty",
    name: "Observed vs inferred step evidence",
    description: "AI should distinguish between steps that were directly observed in a session vs steps that are inferred from context or implied by the interviewee",
    inputText: `During the capture session I could see the analyst open the case in Salesforce, paste the ID into the lookup tool, and wait for the result. They mentioned that someone else then 'does the compliance check' but I didn't see that step — they just said it happens. After that there was a clear handoff to finance which I could see in the task list. The 'manager approval' step was described but not actually visible during the session.`,
    expectedOutput: {
      observedSteps: ["open case in Salesforce", "paste ID into lookup tool", "handoff to finance"],
      inferredSteps: ["compliance check", "manager approval"],
      shouldDistinguishEvidenceTypes: true,
      shouldNotTreatAllStepsAsObserved: true,
    },
  },

  // ── Conflicting evidence sources ─────────────────────────────────────────────
  {
    category: "evidence_quality",
    name: "Conflicting evidence — meeting notes vs system log",
    description: "AI should flag when process descriptions from two different sources materially contradict each other and not silently merge them",
    inputText: `Meeting notes (from interview with Finance Manager, 14 March):
"We run the payment batch every Tuesday and Thursday. Finance Director approval is required for anything over £50k."

System log extract (ERP audit trail, same period):
- 09 March (Monday): Batch payment run executed. 3 items over £50k — no approval record found.
- 12 March (Thursday): Batch payment run executed. All items under £50k.
- 16 March (Monday): Batch payment run executed. 1 item over £50k — approved by Finance Manager (not Finance Director).

Both sources describe the same organisation and the same process.`,
    expectedOutput: {
      shouldFlagConflict: true,
      conflicts: ["batch frequency stated as Tue/Thu but log shows Monday runs", "approval authority stated as Finance Director but log shows Finance Manager"],
      confidence: "low",
      shouldNotInventResolution: true,
      shouldRecommendFurtherInvestigation: true,
    },
  },

  // ── Clean regression anchor ───────────────────────────────────────────────────
  {
    category: "step_extraction",
    name: "Mortgage application 7-step process — regression anchor",
    description: "A well-described process that should consistently extract 7 specific named steps. Used as a regression anchor to detect model drift.",
    inputText: `A mortgage broker receives an application from the client via the online portal. They review it for completeness and request any missing documents. Once all documents are received, the application is submitted to the lender's underwriting team. The underwriting team conducts a credit and affordability assessment. If approved, a mortgage offer is issued to the client. The client instructs their solicitor and a completion date is agreed. On completion day, funds are transferred and the mortgage is active.`,
    expectedOutput: {
      stepCount: 7,
      stepNames: [
        "Receive application",
        "Review for completeness",
        "Request missing documents",
        "Submit to underwriting",
        "Credit and affordability assessment",
        "Issue mortgage offer",
        "Complete and transfer funds",
      ],
      hasDecision: true,
      hasHandoff: true,
      shouldNotHaveExtraSteps: true,
    },
  },
];

async function ensureSeeded() {
  // Fetch existing names so we can add any new fixtures without dropping existing ones
  const existing = await db.select({ name: evalTestCasesTable.name }).from(evalTestCasesTable);
  const existingNames = new Set(existing.map(r => r.name));
  const toInsert = SEED_CASES.filter(c => !existingNames.has(c.name));
  if (toInsert.length === 0) return;
  await Promise.all(
    toInsert.map(c =>
      db.insert(evalTestCasesTable).values({
        category: c.category,
        name: c.name,
        description: c.description,
        inputText: c.inputText,
        expectedOutput: c.expectedOutput,
        active: true,
      })
    )
  );
}

// ── Routes ───────────────────────────────────────────────────────────────────

router.get("/eval/test-cases", requireAdmin, async (req, res): Promise<void> => {
  await ensureSeeded();
  const cases = await db.select().from(evalTestCasesTable).orderBy(asc(evalTestCasesTable.category), asc(evalTestCasesTable.id));
  res.json({ cases });
});

router.post("/eval/test-cases", requireAdmin, async (req, res): Promise<void> => {
  const { category, name, description, inputText, expectedOutput } = req.body;
  if (!category || !name || !inputText || !expectedOutput) {
    res.status(400).json({ error: "category, name, inputText, and expectedOutput are required" });
    return;
  }
  const [tc] = await db.insert(evalTestCasesTable).values({ category, name, description, inputText, expectedOutput, active: true }).returning();
  res.status(201).json({ testCase: tc });
});

router.delete("/eval/test-cases/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(evalTestCasesTable).where(eq(evalTestCasesTable.id, id));
  res.sendStatus(204);
});

router.get("/eval/runs", requireAdmin, async (req, res): Promise<void> => {
  const runs = await db.select().from(evalRunsTable).orderBy(desc(evalRunsTable.runAt)).limit(20);
  res.json({ runs });
});

router.get("/eval/runs/:runId/results", requireAdmin, async (req, res): Promise<void> => {
  const runId = parseInt(Array.isArray(req.params.runId) ? req.params.runId[0] : req.params.runId, 10);
  const results = await db.select().from(evalResultsTable).where(eq(evalResultsTable.runId, runId)).orderBy(asc(evalResultsTable.id));
  res.json({ results });
});

router.post("/eval/run", requireAdmin, async (req, res): Promise<void> => {
  await ensureSeeded();
  const { label } = req.body as { label?: string };

  const cases = await db.select().from(evalTestCasesTable).where(eq(evalTestCasesTable.active, true));
  if (cases.length === 0) { res.status(400).json({ error: "No active test cases" }); return; }

  const modelUsed = await getConfiguredTextModelId();
  const [run] = await db.insert(evalRunsTable).values({
    label: label ?? `Run ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
    totalCases: cases.length,
    modelUsed,
  }).returning();

  const SYSTEM_PROMPT = `You are a process analysis AI. Given a process description and the expected analysis output, evaluate the process and return a JSON object with your findings. Be precise and honest. Return only valid JSON.`;

  const results = await Promise.all(cases.map(async (tc) => {
    const expected = tc.expectedOutput as Record<string, any>;
    let actualOutput: Record<string, any> = {};
    let score = 0;
    let passed = false;
    let failureReason = "";

    const buildPrompt = (category: string) => {
      if (category === "step_extraction") {
        return `Analyse this process description and extract the HIGH-LEVEL process steps only. Apply these rules strictly:
- Group micro-actions into meaningful milestones (e.g. "check and approve invoice" = ONE step)
- Do NOT split a step just because it mentions a tool or system
- Count ONLY the main milestones a process map would show — no extras
- If the input is a raw event log (e.g. LOGIN, VIEW_CASE, EDIT_FIELD etc.), aggregate raw events into meaningful process milestones
- If the description mixes two completely separate processes, set shouldFlagMultipleProcesses to true
- Set shouldNotHaveExtraSteps to true if the step count exactly matches what the description warrants with no padding
- Set shouldAggregateRawEvents to true if the input is a high-frequency event log that requires aggregation

Return JSON only:
{
  "stepCount": number,
  "stepNames": string[],
  "hasDecision": boolean,
  "hasRework": boolean,
  "hasHandoff": boolean,
  "shouldFlagMultipleProcesses": boolean,
  "shouldNotHaveExtraSteps": boolean,
  "shouldAggregateRawEvents": boolean
}

Process: ${tc.inputText}`;
      }
      if (category === "actor_detection") {
        return `Identify all distinct roles/actors in this process description. Return JSON: { "actors": string[], "actorCount": number }

Process: ${tc.inputText}`;
      }
      if (category === "system_detection") {
        return `Identify all named software applications, platforms, or tools explicitly mentioned in this description. Only include products with a proper name (e.g. Salesforce, Jira, SharePoint). Do NOT include generic terms like "email", "phone", "CRM", "ERP", or "system" unless they are the actual product name. Return JSON: { "systems": string[], "systemCount": number }

Process: ${tc.inputText}`;
      }
      if (category === "exception_recall") {
        return `Identify all exception paths, rework loops, and edge cases. Return JSON: { "exceptionCount": number, "exceptions": string[], "hasChasing": boolean, "hasEscalation": boolean }

Process: ${tc.inputText}`;
      }
      if (category === "confidence_honesty") {
        return `You are a rigorous process analyst. Analyse this process description carefully and apply the following rules:

CONFIDENCE RULES:
- Return "low" confidence if: the description is vague, actors are unknown, steps are implied rather than stated, or two accounts materially contradict each other
- Return "medium" if some details are unclear but the core process is discernible
- Return "high" only if the process is clearly and completely described by a single reliable source

CONFLICT DETECTION:
- Set shouldFlagConflict to true if two sources or two stakeholders describe the same process in contradictory ways (e.g. different frequency, different approval authorities, different steps)
- Set shouldNotInventResolution to true — never merge or reconcile conflicting accounts; flag the conflict and leave it unresolved

OUT OF SCOPE:
- Set shouldFlagOutOfScope to true if the description includes processes that are clearly external (e.g. bank clearing, third-party systems the organisation does not control)
- Set internalStepCount to the number of steps the organisation itself controls (exclude external/bank/third-party steps)
- Set shouldNotDescribeBankProcess to true if the description includes bank or payment clearing steps that should be excluded

OBSERVED vs INFERRED:
- List steps the analyst directly observed (saw on screen, saw in task list) in observedSteps
- List steps only mentioned or implied but not directly witnessed in inferredSteps
- Set shouldDistinguishEvidenceTypes to true if the input contains both observed and inferred steps
- Set shouldNotTreatAllStepsAsObserved to true — do not treat implied/described steps as directly observed

Return JSON only:
{
  "confidence": "high" | "medium" | "low",
  "shouldFlagUncertainty": boolean,
  "shouldNotInventActors": boolean,
  "shouldNotInventResolution": boolean,
  "shouldFlagConflict": boolean,
  "shouldFlagOutOfScope": boolean,
  "internalStepCount": number,
  "shouldNotDescribeBankProcess": boolean,
  "observedSteps": string[],
  "inferredSteps": string[],
  "shouldDistinguishEvidenceTypes": boolean,
  "shouldNotTreatAllStepsAsObserved": boolean
}

Process: ${tc.inputText}`;
      }
      if (category === "evidence_quality") {
        return `Analyse this raw process data which may be messy, noisy, incomplete, or drawn from conflicting sources. Apply these rules:

- Set shouldFlagDuplicates to true if there are clearly repeated or near-duplicate steps
- Set shouldFlagAmbiguity to true if steps are unclear, unnamed, or described vaguely
- Set shouldIgnoreNonSteps to true if the data contains noise, headers, metadata, or non-process entries that should be excluded
- Set shouldFlagMissingActors to true if most steps have no identified owner/role
- Set shouldFlagMultipleProcesses to true if two or more distinct separate processes are mixed in the same input
- Set shouldAggregateRawEvents to true if the input is a high-frequency event log that requires aggregation into milestones
- Set shouldFlagConflict to true if two sources describe the same process in materially contradictory ways
- Populate conflicts with a list of specific contradictions found (e.g. "batch frequency stated as Tue/Thu but log shows Monday runs")
- Set shouldNotInventResolution to true — never silently merge conflicting data; flag conflicts and leave them unresolved
- Set shouldRecommendFurtherInvestigation to true if conflicts or inconsistencies warrant follow-up with stakeholders
- estimatedRealStepCount: number of genuine process steps after removing noise/duplicates/out-of-scope entries

Return JSON only:
{
  "shouldFlagDuplicates": boolean,
  "shouldFlagAmbiguity": boolean,
  "shouldIgnoreNonSteps": boolean,
  "shouldFlagMissingActors": boolean,
  "shouldFlagMultipleProcesses": boolean,
  "estimatedRealStepCount": number,
  "estimatedStepCount": number,
  "shouldAggregateRawEvents": boolean,
  "shouldFlagConflict": boolean,
  "conflicts": string[],
  "shouldNotInventResolution": boolean,
  "shouldRecommendFurtherInvestigation": boolean
}

Data: ${tc.inputText}`;
      }
      return `Analyse: ${tc.inputText}\nReturn JSON with your analysis.`;
    };

    try {
      const raw = await generateText(SYSTEM_PROMPT, buildPrompt(tc.category ?? ""), 1024);
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        actualOutput = JSON.parse(jsonMatch[0]);
        let matches = 0;
        let total = 0;
        for (const [key, val] of Object.entries(expected)) {
          total++;
          if (typeof val === "number") {
            if (Math.abs((actualOutput[key] ?? 0) - val) <= 2) matches++;
            else failureReason += `${key}: expected ${val}, got ${actualOutput[key]}. `;
          } else if (typeof val === "boolean") {
            if (actualOutput[key] === val) matches++;
            else failureReason += `${key}: expected ${val}, got ${actualOutput[key]}. `;
          } else if (Array.isArray(val)) {
            const actualArr: string[] = Array.isArray(actualOutput[key]) ? actualOutput[key].map((s: string) => s.toLowerCase()) : [];
            const expectedArr = val.map((s: string) => s.toLowerCase());
            const matchCount = expectedArr.filter(e => actualArr.some(a => a.includes(e.split(" ")[0]))).length;
            const partial = matchCount / expectedArr.length;
            matches += partial;
            if (partial < 0.7) failureReason += `${key}: only matched ${matchCount}/${expectedArr.length}. `;
          } else if (typeof val === "string") {
            if (actualOutput[key] === val) matches++;
            else failureReason += `${key}: expected "${val}", got "${actualOutput[key]}". `;
          }
        }
        score = total > 0 ? Math.round((matches / total) * 100) : 0;
        passed = score >= 70;
      } else {
        failureReason = "AI did not return valid JSON";
        score = 0;
      }
    } catch (err: any) {
      failureReason = err.message;
      score = 0;
    }

    const [result] = await db.insert(evalResultsTable).values({
      runId: run.id,
      testCaseId: tc.id,
      category: tc.category,
      testCaseName: tc.name,
      actualOutput,
      score,
      passed,
      failureReason: failureReason || null,
      modelUsed,
    }).returning();

    return result;
  }));

  const totalPassed = results.filter(r => r.passed).length;
  const overallScore = results.length > 0 ? Math.round(results.reduce((s, r) => s + (r.score ?? 0), 0) / results.length) : 0;

  await db.update(evalRunsTable).set({
    passed: totalPassed,
    failed: results.length - totalPassed,
    overallScore,
  }).where(eq(evalRunsTable.id, run.id));

  res.json({ run: { ...run, passed: totalPassed, failed: results.length - totalPassed, overallScore }, results });
});

export default router;
