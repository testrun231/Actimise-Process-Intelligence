import { Router } from "express";
import { db } from "@workspace/db";
import {
  engagementsTable, organisationsTable, rootCausesTable, processStepsTable,
  recommendationsTable,
} from "@workspace/db";
import { eq, or, ilike } from "drizzle-orm";
import { requireConsultant } from "../lib/auth";
import { decryptFields } from "../lib/crypto";

const router = Router();

router.get("/search", requireConsultant, async (req, res): Promise<void> => {
  const q = String(req.query.q ?? "").trim();
  const type = String(req.query.type ?? "all");

  if (q.length < 2) {
    res.status(400).json({ error: "Query must be at least 2 characters" });
    return;
  }

  const pattern = `%${q}%`;
  const results: Array<{
    id: number;
    engagementId: number;
    engagementTitle: string;
    orgName: string | null;
    type: string;
    title: string;
    excerpt: string | null;
  }> = [];

  try {
    if (type === "all" || type === "engagements") {
      const engagements = await db
        .select({
          id: engagementsTable.id,
          title: engagementsTable.title,
          orgName: organisationsTable.name,
        })
        .from(engagementsTable)
        .leftJoin(organisationsTable, eq(engagementsTable.organisationId, organisationsTable.id))
        .where(or(ilike(engagementsTable.title, pattern), ilike(organisationsTable.name, pattern)))
        .limit(5);

      for (const e of engagements) {
        results.push({
          id: e.id,
          engagementId: e.id,
          engagementTitle: e.title,
          orgName: e.orgName,
          type: "engagement",
          title: e.title,
          excerpt: e.orgName,
        });
      }
    }

    if (type === "all" || type === "root-causes") {
      const allCauses = await db
        .select({
          id: rootCausesTable.id,
          engagementId: rootCausesTable.engagementId,
          title: rootCausesTable.title,
          description: rootCausesTable.description,
          engTitle: engagementsTable.title,
          orgName: organisationsTable.name,
        })
        .from(rootCausesTable)
        .leftJoin(engagementsTable, eq(rootCausesTable.engagementId, engagementsTable.id))
        .leftJoin(organisationsTable, eq(engagementsTable.organisationId, organisationsTable.id))
        .limit(500);

      const qLower = q.toLowerCase();
      const matchedCauses = allCauses
        .map(c => ({ ...c, ...decryptFields(c, ["title", "description"] as const) }))
        .filter(c => (c.title ?? "").toLowerCase().includes(qLower))
        .slice(0, 5);

      for (const c of matchedCauses) {
        results.push({
          id: c.id,
          engagementId: c.engagementId,
          engagementTitle: c.engTitle ?? "",
          orgName: c.orgName,
          type: "root-cause",
          title: c.title,
          excerpt: c.description ? c.description.slice(0, 120) : null,
        });
      }
    }

    if (type === "all" || type === "recommendations") {
      const allRecs = await db
        .select({
          id: recommendationsTable.id,
          engagementId: recommendationsTable.engagementId,
          title: recommendationsTable.title,
          description: recommendationsTable.description,
          engTitle: engagementsTable.title,
          orgName: organisationsTable.name,
        })
        .from(recommendationsTable)
        .leftJoin(engagementsTable, eq(recommendationsTable.engagementId, engagementsTable.id))
        .leftJoin(organisationsTable, eq(engagementsTable.organisationId, organisationsTable.id))
        .limit(500);

      const qLower = q.toLowerCase();
      const matchedRecs = allRecs
        .map(r => ({ ...r, ...decryptFields(r, ["title", "description"] as const) }))
        .filter(r => (r.title ?? "").toLowerCase().includes(qLower))
        .slice(0, 5);

      for (const r of matchedRecs) {
        results.push({
          id: r.id,
          engagementId: r.engagementId,
          engagementTitle: r.engTitle ?? "",
          orgName: r.orgName,
          type: "recommendation",
          title: r.title,
          excerpt: r.description ? r.description.slice(0, 120) : null,
        });
      }
    }

    if (type === "all" || type === "steps") {
      const allSteps = await db
        .select({
          id: processStepsTable.id,
          engagementId: processStepsTable.engagementId,
          name: processStepsTable.stepName,
          desc: processStepsTable.description,
          engTitle: engagementsTable.title,
          orgName: organisationsTable.name,
        })
        .from(processStepsTable)
        .leftJoin(engagementsTable, eq(processStepsTable.engagementId, engagementsTable.id))
        .leftJoin(organisationsTable, eq(engagementsTable.organisationId, organisationsTable.id))
        .limit(500);

      const qLower = q.toLowerCase();
      const matchedSteps = allSteps
        .map(s => ({ ...s, ...decryptFields({ stepName: s.name, description: s.desc }, ["stepName", "description"] as const) }))
        .filter(s => (s.stepName ?? s.name ?? "").toLowerCase().includes(qLower))
        .slice(0, 5);

      for (const s of matchedSteps) {
        results.push({
          id: s.id,
          engagementId: s.engagementId,
          engagementTitle: s.engTitle ?? "",
          orgName: s.orgName,
          type: "step",
          title: s.stepName ?? s.name,
          excerpt: s.description ? s.description.slice(0, 120) : null,
        });
      }
    }

    res.json(results);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
