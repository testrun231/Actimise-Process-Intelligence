import { db } from "@workspace/db";
import { engagementActivityTable } from "@workspace/db";

export async function logActivity(opts: {
  engagementId: number;
  userId: number;
  userName: string;
  action: string;
  detail?: string;
}) {
  try {
    await db.insert(engagementActivityTable).values({
      engagementId: opts.engagementId,
      userId: opts.userId,
      userName: opts.userName,
      action: opts.action,
      detail: opts.detail ?? null,
    });
  } catch {
    // Never let activity logging crash the main operation
  }
}
