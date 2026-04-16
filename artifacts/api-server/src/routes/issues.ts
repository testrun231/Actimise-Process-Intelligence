import { Router } from "express";
import { db } from "@workspace/db";
import { clientIssuesTable, engagementsTable, usersTable, settingsTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { requireAuth, requireConsultant, requireEngagementAccess } from "../lib/auth";
import { sendIssueResolvedNotification } from "../lib/email";

const router = Router();

router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

// List all issues (admin sees all; consultants scoped to their engagements)
router.get("/issues", requireConsultant, async (req, res): Promise<void> => {
  const user = req.user!;
  try {
    let query = db
      .select({
        id: clientIssuesTable.id,
        engagementId: clientIssuesTable.engagementId,
        engagementTitle: engagementsTable.title,
        raisedByUserId: clientIssuesTable.raisedByUserId,
        raisedByName: clientIssuesTable.raisedByName,
        title: clientIssuesTable.title,
        description: clientIssuesTable.description,
        priority: clientIssuesTable.priority,
        status: clientIssuesTable.status,
        resolution: clientIssuesTable.resolution,
        resolvedByName: clientIssuesTable.resolvedByName,
        resolvedAt: clientIssuesTable.resolvedAt,
        createdAt: clientIssuesTable.createdAt,
        updatedAt: clientIssuesTable.updatedAt,
      })
      .from(clientIssuesTable)
      .leftJoin(engagementsTable, eq(clientIssuesTable.engagementId, engagementsTable.id))
      .$dynamic();

    if (user.role !== "actimise_admin") {
      // Consultants only see issues from their own engagements
      const { inArray } = await import("drizzle-orm");
      const engagements = await db
        .select({ id: engagementsTable.id })
        .from(engagementsTable)
        .where(eq(engagementsTable.leadConsultantId, user.userId));
      const engIds = engagements.map(e => e.id);
      if (engIds.length === 0) { res.json([]); return; }
      query = query.where(inArray(clientIssuesTable.engagementId, engIds));
    }

    const issues = await query.orderBy(desc(clientIssuesTable.createdAt));
    res.json(issues);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get issues for a specific engagement (any authenticated user with access)
router.get("/engagements/:engId/issues", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  try {
    const issues = await db
      .select()
      .from(clientIssuesTable)
      .where(eq(clientIssuesTable.engagementId, engId))
      .orderBy(desc(clientIssuesTable.createdAt));
    res.json(issues);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Raise a new issue (any authenticated user)
router.post("/engagements/:engId/issues", requireAuth, async (req, res): Promise<void> => {
  const engId = parseInt(Array.isArray(req.params.engId) ? req.params.engId[0] : req.params.engId, 10);
  const authUser = (req as any).user;
  const { title, description, priority = "medium" } = req.body as { title: string; description: string; priority?: string };

  if (!title?.trim() || !description?.trim()) {
    res.status(400).json({ error: "Title and description are required" });
    return;
  }

  try {
    const [user] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, authUser.userId));
    const [issue] = await db.insert(clientIssuesTable).values({
      engagementId: engId,
      raisedByUserId: authUser.userId,
      raisedByName: user?.name ?? authUser.email,
      title: title.trim(),
      description: description.trim(),
      priority,
    }).returning();

    // Fire-and-forget Slack notification
    try {
      const [settings] = await db.select().from(settingsTable);
      if (settings?.notifyOnNewIssue && settings?.slackWebhookUrl) {
        const payload = {
          text: `🚨 *New Issue Raised* — ${title}\n*Raised by:* ${user?.name ?? authUser.email}\n*Priority:* ${priority}\n*Description:* ${description}`,
        };
        fetch(settings.slackWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }
    } catch {}

    res.status(201).json(issue);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update issue status/resolution (consultant — scoped to their own engagements)
router.patch("/issues/:issueId", requireConsultant, async (req, res): Promise<void> => {
  const issueId = parseInt(Array.isArray(req.params.issueId) ? req.params.issueId[0] : req.params.issueId, 10);
  const authUser = (req as any).user;
  const { status, resolution, priority } = req.body as { status?: string; resolution?: string; priority?: string };

  try {
    // Consultants can only update issues from their own engagements
    if (authUser.role !== "actimise_admin") {
      const { inArray } = await import("drizzle-orm");
      const [issue] = await db.select({ engagementId: clientIssuesTable.engagementId }).from(clientIssuesTable).where(eq(clientIssuesTable.id, issueId));
      if (!issue) { res.status(404).json({ error: "Issue not found" }); return; }
      const ownedEngs = await db.select({ id: engagementsTable.id }).from(engagementsTable).where(eq(engagementsTable.leadConsultantId, authUser.userId));
      const ownedEngIds = ownedEngs.map((e: { id: number }) => e.id);
      if (!ownedEngIds.includes(issue.engagementId)) {
        res.status(403).json({ error: "You can only manage issues from your own engagements" }); return;
      }
    }

    const updates: Record<string, unknown> = {};
    if (status) updates.status = status;
    if (priority) updates.priority = priority;
    if (resolution !== undefined) updates.resolution = resolution;
    if (status === "resolved") {
      const [user] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, authUser.id));
      updates.resolvedByName = user?.name ?? authUser.email;
      updates.resolvedAt = new Date();
    }
    const [updated] = await db.update(clientIssuesTable).set(updates as any).where(eq(clientIssuesTable.id, issueId)).returning();
    if (!updated) { res.status(404).json({ error: "Issue not found" }); return; }
    res.json(updated);

    // Fire-and-forget after response: notify the issue raiser when resolved
    if (status === "resolved" && updated.raisedByUserId) {
      (async () => {
        const [raiser] = await db.select({ email: usersTable.email, name: usersTable.name }).from(usersTable).where(eq(usersTable.id, updated.raisedByUserId!));
        const [eng] = await db.select({ title: engagementsTable.title }).from(engagementsTable).where(eq(engagementsTable.id, updated.engagementId));
        if (raiser?.email) {
          const portalBase = process.env.APP_URL ?? "https://actimise.replit.app";
          sendIssueResolvedNotification({
            toEmail: raiser.email,
            toName: raiser.name ?? undefined,
            issueTitle: updated.title,
            resolution: updates.resolution as string ?? "",
            resolvedByName: updates.resolvedByName as string ?? "Actimise team",
            engagementTitle: eng?.title ?? "Your engagement",
            portalUrl: `${portalBase}/portal`,
          });
        }
      })().catch(() => {});
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete issue (admin)
router.delete("/issues/:issueId", requireConsultant, async (req, res): Promise<void> => {
  const issueId = parseInt(Array.isArray(req.params.issueId) ? req.params.issueId[0] : req.params.issueId, 10);
  try {
    await db.delete(clientIssuesTable).where(eq(clientIssuesTable.id, issueId));
    res.status(204).send();
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
