import { Router } from "express";
import { db } from "@workspace/db";
import {
  engagementRequestsTable, usersTable, engagementsTable,
  engagementAccessTable, organisationsTable, invitationsTable,
  accessRequestsTable,
} from "@workspace/db";
import { eq, desc, and, sql, inArray } from "drizzle-orm";
import { requireAuth, requireConsultant } from "../lib/auth";
import { z } from "zod";
import { sendEngagementRequestNotification, sendEngagementRequestOutcome } from "../lib/email";
import { getNotifySettings, postToSlack } from "../lib/slack";

const router = Router();

/** Returns true if the consultant leads an engagement with this client, or invited them. */
async function consultantOwnsClient(consultantId: number, clientUserId: number): Promise<boolean> {
  const engagements = await db.select({ id: engagementsTable.id })
    .from(engagementsTable)
    .where(eq(engagementsTable.leadConsultantId, consultantId));
  const engIds = engagements.map(e => e.id);
  if (engIds.length > 0) {
    const [accessRow] = await db.select({ userId: engagementAccessTable.userId })
      .from(engagementAccessTable)
      .where(and(inArray(engagementAccessTable.engagementId, engIds), eq(engagementAccessTable.userId, clientUserId)));
    if (accessRow) return true;
  }
  // Also check invitations
  const [clientUser] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, clientUserId));
  if (clientUser) {
    const [invite] = await db.select({ id: invitationsTable.id })
      .from(invitationsTable)
      .where(and(eq(invitationsTable.invitedByUserId, consultantId), eq(invitationsTable.email, clientUser.email)));
    if (invite) return true;
  }
  return false;
}

const CreateRequestBody = z.object({
  companyName: z.string().min(1).max(200),
  sector: z.string().optional().nullable(),
  size: z.string().optional().nullable(),
  engagementTitle: z.string().optional().nullable(),
  message: z.string().max(2000).optional().nullable(),
});

function baseRequestQuery() {
  const clientUser = usersTable;
  return db
    .select({
      id: engagementRequestsTable.id,
      companyName: engagementRequestsTable.companyName,
      sector: engagementRequestsTable.sector,
      size: engagementRequestsTable.size,
      engagementTitle: engagementRequestsTable.engagementTitle,
      message: engagementRequestsTable.message,
      status: engagementRequestsTable.status,
      consultantNotes: engagementRequestsTable.consultantNotes,
      engagementId: engagementRequestsTable.engagementId,
      createdAt: engagementRequestsTable.createdAt,
      updatedAt: engagementRequestsTable.updatedAt,
      clientUserId: engagementRequestsTable.clientUserId,
      clientName: clientUser.name,
      clientEmail: clientUser.email,
    })
    .from(engagementRequestsTable)
    .innerJoin(clientUser, eq(engagementRequestsTable.clientUserId, clientUser.id));
}

router.post("/portal/engagement-requests", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  if (user.role !== "client_owner" && user.role !== "client_viewer") {
    res.status(403).json({ error: "Clients only." });
    return;
  }

  const parsed = CreateRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Company name is required." });
    return;
  }

  const { companyName, sector, size, engagementTitle, message } = parsed.data;

  const [request] = await db.insert(engagementRequestsTable).values({
    clientUserId: user.userId,
    companyName: companyName.trim(),
    sector: sector ?? null,
    size: size ?? null,
    engagementTitle: engagementTitle?.trim() || null,
    message: message?.trim() || null,
    status: "pending",
  }).returning();

  // Determine who to notify: the lead consultant on the client's most recent engagement,
  // or all admins if the client has no existing engagements.
  (async () => {
    try {
      const [clientUserRow] = await db.select({ name: usersTable.name, email: usersTable.email })
        .from(usersTable).where(eq(usersTable.id, user.userId));

      // Find the lead consultant for the client's most recent engagement
      const recentAccess = await db.select({ engagementId: engagementAccessTable.engagementId })
        .from(engagementAccessTable)
        .where(eq(engagementAccessTable.userId, user.userId))
        .limit(5);

      let consultantsToNotify: { name: string; email: string }[] = [];

      if (recentAccess.length > 0) {
        const engIds = recentAccess.map(a => a.engagementId);
        const engs = await db.select({
          leadConsultantId: engagementsTable.leadConsultantId,
        })
          .from(engagementsTable)
          .where(sql`${engagementsTable.id} = ANY(ARRAY[${sql.join(engIds.map(id => sql`${id}`), sql`, `)}]::int[])`)
          .orderBy(desc(engagementsTable.updatedAt))
          .limit(3);

        const consultantIds = [...new Set(engs.map(e => e.leadConsultantId).filter(Boolean) as number[])];
        if (consultantIds.length > 0) {
          const consultants = await db.select({ name: usersTable.name, email: usersTable.email })
            .from(usersTable)
            .where(sql`${usersTable.id} = ANY(ARRAY[${sql.join(consultantIds.map(id => sql`${id}`), sql`, `)}]::int[])`);
          consultantsToNotify = consultants;
        }
      }

      // Fall back to all admins if no consultant found
      if (consultantsToNotify.length === 0) {
        consultantsToNotify = await db.select({ name: usersTable.name, email: usersTable.email })
          .from(usersTable)
          .where(sql`${usersTable.role} IN ('actimise_admin', 'actimise_consultant')`);
      }

      const notify = await getNotifySettings();

      if (notify.notifyEmailEngagementRequest) {
        for (const consultant of consultantsToNotify) {
          const emailResult = await sendEngagementRequestNotification({
            toEmail: consultant.email,
            toName: consultant.name,
            clientName: clientUserRow?.name ?? "A client",
            clientEmail: clientUserRow?.email ?? "",
            companyName,
            sector: sector ?? undefined,
            size: size ?? undefined,
            engagementTitle: engagementTitle ?? undefined,
            message: message ?? undefined,
            requestId: request.id,
          });
          if (!emailResult.sent) {
            console.error(`[engagement-requests] request notification email failed for ${consultant.email}: ${emailResult.error ?? emailResult.code}`);
          }
        }
      }

      if (notify.notifySlackEngagementRequest) {
        const appUrl = process.env.PUBLIC_APP_URL ?? process.env.APP_URL ?? "https://actimise.replit.app";
        await postToSlack(
          `📋 *New engagement request* — ${clientUserRow?.name ?? "A client"} (${companyName})`,
          [
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text: `*New engagement request submitted via client portal*\n*Client:* ${clientUserRow?.name ?? "Unknown"} — ${clientUserRow?.email ?? ""}\n*Company:* ${companyName}${sector ? `\n*Sector:* ${sector}` : ""}${engagementTitle ? `\n*Engagement:* ${engagementTitle}` : ""}${message ? `\n*Message:* ${message}` : ""}`,
              },
            },
            {
              type: "actions",
              elements: [{
                type: "button",
                text: { type: "plain_text", text: "Review Request" },
                url: `${appUrl}/console/engagement-requests`,
                style: "primary",
              }],
            },
          ]
        );
      }
    } catch (err) {
      console.error("[engagement-requests] notification error:", err);
    }
  })();

  res.status(201).json(request);
});

// Client: view their own requests
router.get("/portal/engagement-requests", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  const requests = await baseRequestQuery()
    .where(eq(engagementRequestsTable.clientUserId, user.userId))
    .orderBy(desc(engagementRequestsTable.createdAt));
  res.json(requests);
});

// Consultant/Admin: view requests
router.get("/engagement-requests", requireAuth, requireConsultant, async (req, res): Promise<void> => {
  const user = req.user!;
  let query = baseRequestQuery();
  let canSeePortalRequests = true;

  if (user.role !== "actimise_admin") {
    // Consultants see only requests from clients in their engagements or sent by clients they invited
    const engagements = await db.select({ id: engagementsTable.id })
      .from(engagementsTable)
      .where(eq(engagementsTable.leadConsultantId, user.userId));
    const engIds = engagements.map(e => e.id);

    const clientIds = new Set<number>();
    if (engIds.length > 0) {
      const accessRows = await db.select({ userId: engagementAccessTable.userId })
        .from(engagementAccessTable)
        .where(inArray(engagementAccessTable.engagementId, engIds));
      for (const row of accessRows) clientIds.add(row.userId);
    }

    // Also include clients invited by this consultant
    const invitedRows = await db.select({ email: invitationsTable.email })
      .from(invitationsTable)
      .where(eq(invitationsTable.invitedByUserId, user.userId));
    if (invitedRows.length > 0) {
      const emails = invitedRows.map(r => r.email);
      const matchedUsers = await db.select({ id: usersTable.id })
        .from(usersTable)
        .where(inArray(usersTable.email, emails));
      for (const row of matchedUsers) clientIds.add(row.id);
    }

    if (clientIds.size === 0) {
      canSeePortalRequests = false;
    } else {
      query = query.where(inArray(engagementRequestsTable.clientUserId, [...clientIds])) as typeof query;
    }
  }

  const portalRequests = canSeePortalRequests
    ? await query.orderBy(desc(engagementRequestsTable.createdAt))
    : [];

  const accessRequests = await db
    .select()
    .from(accessRequestsTable)
    .orderBy(desc(accessRequestsTable.createdAt));

  const unified = [
    ...portalRequests.map((request) => ({
      ...request,
      requestKind: "portal_engagement" as const,
      source: "portal_engagement",
      jobTitle: null,
      reviewedAt: null,
      country: null,
      urgency: null,
      targetProcess: null,
      problemStatement: null,
    })),
    ...accessRequests.map((request) => {
      const source = request.source ?? "manual";
      const requestKind = source === "free_trial" ? "free_trial" : "request_access";
      return {
        id: request.id,
        requestKind,
        source,
        companyName: request.company,
        sector: request.sector,
        size: request.companySize,
        engagementTitle: requestKind === "free_trial"
          ? `${request.company} — Free Process Diagnostic`
          : `${request.company} — Access request`,
        message: request.problemStatement ?? request.message,
        status: request.status,
        consultantNotes: null,
        engagementId: null,
        createdAt: request.createdAt,
        updatedAt: request.reviewedAt ?? request.createdAt,
        reviewedAt: request.reviewedAt,
        clientUserId: null,
        clientName: request.name,
        clientEmail: request.email,
        jobTitle: request.jobTitle,
        country: request.country,
        urgency: request.urgency,
        targetProcess: request.targetProcess,
        problemStatement: request.problemStatement,
      };
    }),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  res.json(unified);
});

// Consultant/Admin: approve a request → create the engagement
router.patch("/engagement-requests/:id/approve", requireAuth, requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  const body = z.object({
    consultantNotes: z.string().max(2000).optional().nullable(),
    leadConsultantId: z.number().optional().nullable(),
    engagementType: z.enum(["full", "trial"]).optional().default("full"),
  }).safeParse(req.body);

  if (!body.success) { res.status(400).json({ error: "Invalid body." }); return; }

  const [request] = await db.select().from(engagementRequestsTable).where(eq(engagementRequestsTable.id, id));
  if (!request) { res.status(404).json({ error: "Request not found." }); return; }
  if (request.status !== "pending") {
    res.status(400).json({ error: "Request has already been reviewed." });
    return;
  }

  // Consultants can only approve requests from their own clients
  if (user.role !== "actimise_admin") {
    const isOwnClient = await consultantOwnsClient(user.userId, request.clientUserId);
    if (!isOwnClient) { res.status(403).json({ error: "You can only act on requests from your own clients" }); return; }
  }

  const leadConsultantId = body.data.leadConsultantId ?? user.userId;
  const isTrial = body.data.engagementType === "trial";

  // Create the organisation + engagement + access in a transaction
  const eng = await db.transaction(async (tx) => {
    const [org] = await tx.insert(organisationsTable).values({
      name: request.companyName,
      sector: request.sector ?? null,
      size: request.size ?? null,
    }).returning();

    const title = request.engagementTitle || `${request.companyName} — Process Improvement Programme`;
    const [eng] = await tx.insert(engagementsTable).values({
      title,
      organisationId: org.id,
      leadConsultantId,
      clientCanAdvancePhase: false,
      deliveryMode: "reviewed",
      autoReleaseEnabled: false,
      isFreeTrialEngagement: isTrial,
    }).returning();

    await tx.insert(engagementAccessTable).values({
      engagementId: eng.id,
      userId: request.clientUserId,
      role: "client_owner",
    });

    await tx.update(usersTable)
      .set({ organisationId: org.id })
      .where(and(eq(usersTable.id, request.clientUserId), sql`${usersTable.organisationId} IS NULL`));

    return eng;
  });

  // Mark request as approved
  await db.update(engagementRequestsTable).set({
    status: "approved",
    reviewedBy: user.userId,
    reviewedAt: new Date(),
    consultantNotes: body.data.consultantNotes ?? null,
    engagementId: eng.id,
    updatedAt: new Date(),
  }).where(eq(engagementRequestsTable.id, id));

  // Notify the client
  (async () => {
    try {
      const [clientUser] = await db.select({ name: usersTable.name, email: usersTable.email })
        .from(usersTable).where(eq(usersTable.id, request.clientUserId));
      if (clientUser) {
        const emailResult = await sendEngagementRequestOutcome({
          toEmail: clientUser.email,
          toName: clientUser.name,
          approved: true,
          companyName: request.companyName,
          consultantNotes: body.data.consultantNotes ?? undefined,
          engagementId: eng.id,
        });
        if (!emailResult.sent) {
          console.error(`[engagement-requests] approval email failed for ${clientUser.email}: ${emailResult.error ?? emailResult.code}`);
        }
      }
    } catch (err) {
      console.error("[engagement-requests] outcome notification error:", err);
    }
  })();

  res.json({ success: true, engagementId: eng.id });
});

// Consultant/Admin: reject a request
router.patch("/engagement-requests/:id/reject", requireAuth, requireConsultant, async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const user = req.user!;

  const body = z.object({
    consultantNotes: z.string().max(2000).optional().nullable(),
  }).safeParse(req.body);

  const [request] = await db.select().from(engagementRequestsTable).where(eq(engagementRequestsTable.id, id));
  if (!request) { res.status(404).json({ error: "Request not found." }); return; }
  if (request.status !== "pending") {
    res.status(400).json({ error: "Request has already been reviewed." });
    return;
  }

  // Consultants can only reject requests from their own clients
  if (user.role !== "actimise_admin") {
    const isOwnClient = await consultantOwnsClient(user.userId, request.clientUserId);
    if (!isOwnClient) { res.status(403).json({ error: "You can only act on requests from your own clients" }); return; }
  }

  await db.update(engagementRequestsTable).set({
    status: "rejected",
    reviewedBy: user.userId,
    reviewedAt: new Date(),
    consultantNotes: body.success ? (body.data.consultantNotes ?? null) : null,
    updatedAt: new Date(),
  }).where(eq(engagementRequestsTable.id, id));

  // Notify the client
  (async () => {
    try {
      const [clientUser] = await db.select({ name: usersTable.name, email: usersTable.email })
        .from(usersTable).where(eq(usersTable.id, request.clientUserId));
      if (clientUser) {
        const emailResult = await sendEngagementRequestOutcome({
          toEmail: clientUser.email,
          toName: clientUser.name,
          approved: false,
          companyName: request.companyName,
          consultantNotes: body.success ? (body.data.consultantNotes ?? undefined) : undefined,
        });
        if (!emailResult.sent) {
          console.error(`[engagement-requests] rejection email failed for ${clientUser.email}: ${emailResult.error ?? emailResult.code}`);
        }
      }
    } catch (err) {
      console.error("[engagement-requests] outcome notification error:", err);
    }
  })();

  res.json({ success: true });
});

export default router;
