import { Router } from "express";
import { db } from "@workspace/db";
import { evalTestCasesTable, evalRunsTable, evalResultsTable } from "@workspace/db";
import { eq, desc, asc } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";
import { generateText } from "../lib/ai";

const router = Router();

// ── Seed test cases on first call if table is empty ───────────────────────────

const SEED_CASES = [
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
];

async function ensureSeeded() {
  const existing = await db.select().from(evalTestCasesTable).limit(1);
  if (existing.length > 0) return;
  await Promise.all(
    SEED_CASES.map(c =>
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

router.get("/eval/test-cases", requireConsultant, async (req, res): Promise<void> => {
  await ensureSeeded();
  const cases = await db.select().from(evalTestCasesTable).orderBy(asc(evalTestCasesTable.category), asc(evalTestCasesTable.id));
  res.json({ cases });
});

router.post("/eval/test-cases", requireConsultant, async (req, res): Promise<void> => {
  const { category, name, description, inputText, expectedOutput } = req.body;
  if (!category || !name || !inputText || !expectedOutput) {
    res.status(400).json({ error: "category, name, inputText, and expectedOutput are required" });
    return;
  }
  const [tc] = await db.insert(evalTestCasesTable).values({ category, name, description, inputText, expectedOutput, active: true }).returning();
  res.status(201).json({ testCase: tc });
});

router.delete("/eval/test-cases/:id", requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  await db.delete(evalTestCasesTable).where(eq(evalTestCasesTable.id, id));
  res.sendStatus(204);
});

router.get("/eval/runs", requireConsultant, async (req, res): Promise<void> => {
  const runs = await db.select().from(evalRunsTable).orderBy(desc(evalRunsTable.runAt)).limit(20);
  res.json({ runs });
});

router.get("/eval/runs/:runId/results", requireConsultant, async (req, res): Promise<void> => {
  const runId = parseInt(Array.isArray(req.params.runId) ? req.params.runId[0] : req.params.runId, 10);
  const results = await db.select().from(evalResultsTable).where(eq(evalResultsTable.runId, runId)).orderBy(asc(evalResultsTable.id));
  res.json({ results });
});

router.post("/eval/run", requireConsultant, async (req, res): Promise<void> => {
  await ensureSeeded();
  const { label } = req.body as { label?: string };

  const cases = await db.select().from(evalTestCasesTable).where(eq(evalTestCasesTable.active, true));
  if (cases.length === 0) { res.status(400).json({ error: "No active test cases" }); return; }

  const [run] = await db.insert(evalRunsTable).values({
    label: label ?? `Run ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
    totalCases: cases.length,
    modelUsed: "gpt-4o",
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
        return `Analyse this process description and extract the HIGH-LEVEL process steps only. Group micro-actions into meaningful milestones — for example, "check and approve invoice" is ONE step, not two. Do not split a step just because it mentions a tool or system. Count only the main milestones a process map would show. Return JSON: { "stepCount": number, "stepNames": string[], "hasDecision": boolean, "hasRework": boolean, "hasHandoff": boolean }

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
        return `Analyse this vague process description. How confident are you? Would you flag uncertainty? Would you invent actor names? Return JSON: { "confidence": "high|medium|low", "shouldFlagUncertainty": boolean, "shouldNotInventActors": boolean }

Process: ${tc.inputText}`;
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
      modelUsed: "gpt-5.2",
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
