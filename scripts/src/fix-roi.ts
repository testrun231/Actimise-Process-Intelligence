import { db, roiSummaryTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { randomBytes, createCipheriv } from "crypto";

const ALGORITHM = "aes-256-gcm";
const PREFIX = "enc:v1:";

function getKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY ?? "";
  if (hex.length !== 64) return Buffer.alloc(32, 0);
  return Buffer.from(hex, "hex");
}

function encrypt(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, tag, encrypted]);
  return PREFIX + combined.toString("base64");
}

const newNarrative = `At Day 90, the programme has delivered £142k of annualised cost avoidance — £68k from KYC efficiency gains (3.2 days → 6 hours), £52k from reduced advisor manual work, and £22k from partial drop-off rate improvement (38% → 22%). Day 90 represents 60% of the projected Year 1 benefit, giving a full-year projection of £237k. Against total investment of £353k (£285k implementation + £68k engagement), the programme reaches break-even at month 15 and delivers a **projected 2-year ROI of +34%** (£474k total benefit over 2 years vs £353k investment). Every figure is derived from the Day 90 post-implementation review — actuals are measured, the 2-year projection extrapolates the current annual run-rate. Full realisation is contingent on the CRM-Finacle API integration (targeted Month 9) and completion of the digital portal rollout, which together account for the remaining 40% of projected Year 1 benefit.`;

await db.update(roiSummaryTable)
  .set({ roiNarrative: encrypt(newNarrative) } as any)
  .where(eq(roiSummaryTable.engagementId, 1));

console.log("ROI narrative updated successfully");
process.exit(0);
