import { Router } from "express";
import { db } from "@workspace/db";
import { phaseApprovalsTable, engagementAccessTable, usersTable, engagementsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { logActivity } from "../lib/activity";
import { getNotifySettings, postToSlack } from "../lib/slack";

const PHASE_NAMES: Record<number, string> = {
  1: "Discovery", 2: "Capture", 3: "Diagnose", 4: "Design",
  5: "Plan", 6: "Enable", 7: "Implement", 8: "Measure",
};

const router = Router();

router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

router.get("/engagements/:engId/phase-approvals", async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  try {
    const rows = await db.select({
      id: phaseApprovalsTable.id,
      engagementId: phaseApprovalsTable.engagementId,
      phase: phaseApprovalsTable.phase,
      approvedBy: phaseApprovalsTable.approvedBy,
      approverName: usersTable.name,
      approvedAt: phaseApprovalsTable.approvedAt,
      approvalNote: phaseApprovalsTable.approvalNote,
    }).from(phaseApprovalsTable)
      .innerJoin(usersTable, eq(usersTable.id, phaseApprovalsTable.approvedBy))
      .where(eq(phaseApprovalsTable.engagementId, engId));
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/engagements/:engId/approve-phase", async (req, res): Promise<void> => {
  const engId = parseInt(String(req.params.engId), 10);
  const user = req.user!;
  const { phase, approvalNote } = req.body as { phase: number; approvalNote?: string };

  if (!phase || isNaN(phase) || phase < 1 || phase > 8) {
    res.status(400).json({ error: "phase must be 1-8" });
    return;
  }

  // Only client_owner can approve
  if (!["client_owner"].includes(user.role)) {
    res.status(403).json({ error: "Only client owners can approve phases" });
    return;
  }

  // Verify client has access to this engagement
  const [access] = await db.select().from(engagementAccessTable)
    .where(and(
      eq(engagementAccessTable.engagementId, engId),
      eq(engagementAccessTable.userId, user.userId),
    ));
  if (!access) { res.status(403).json({ error: "Forbidden" }); return; }

  // Check not already approved
  const [existing] = await db.select().from(phaseApprovalsTable)
    .where(and(
      eq(phaseApprovalsTable.engagementId, engId),
      eq(phaseApprovalsTable.phase, phase),
    ));
  if (existing) {
    res.status(409).json({ error: "Phase already approved", approval: existing });
    return;
  }

  try {
    const ipAddress = req.socket?.remoteAddress ?? req.ip ?? null;
    const [approval] = await db.insert(phaseApprovalsTable).values({
      engagementId: engId,
      phase,
      approvedBy: user.userId,
      approvalNote: approvalNote?.trim() ?? null,
      ipAddress,
    }).returning();

    // Log activity
    const phaseName = PHASE_NAMES[phase] ?? `Phase ${phase}`;
    await logActivity({
      engagementId: engId,
      userId: user.userId,
      userName: user.name ?? user.email,
      action: "phase_approved",
      detail: `${phaseName} findings approved`,
    }).catch(() => {});

    // Async notifications (fire-and-forget)
    (async () => {
      try {
        const notify = await getNotifySettings();
        if (!notify.notifySlackPhaseAdvancement) return;

        const [eng] = await db.select({ title: engagementsTable.title })
          .from(engagementsTable).where(eq(engagementsTable.id, engId));
        const [approver] = await db.select({ name: usersTable.name })
          .from(usersTable).where(eq(usersTable.id, user.userId));

        const appUrl = process.env.APP_URL ?? "https://actimise.replit.app";
        await postToSlack(
          `✅ *Phase approved* — ${phaseName} for ${eng?.title ?? `Engagement #${engId}`}`,
          [{
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*Phase approved by client*\n*Engagement:* ${eng?.title ?? `#${engId}`}\n*Phase:* ${phaseName}\n*Approved by:* ${approver?.name ?? user.email}${approvalNote ? `\n*Note:* ${approvalNote}` : ""}`,
            },
          }, {
            type: "actions",
            elements: [{
              type: "button",
              text: { type: "plain_text", text: "Open Engagement" },
              url: `${appUrl}/console/engagements/${engId}`,
            }],
          }]
        );
      } catch { /* never block */ }
    })();

    res.status(201).json(approval);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
