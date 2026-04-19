import { Router, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { captureRecordingsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth, requireEngagementAccess } from "../lib/auth";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";
import { Readable } from "stream";
import { z } from "zod";

const router = Router();
const objectStorage = new ObjectStorageService();

router.use(requireAuth);
router.param("engId", (req, res, next) => requireEngagementAccess(req, res, next));

// ── Allowed MIME types for recordings ────────────────────────────────────────
const ALLOWED_MIME_TYPES = new Set([
  "video/webm", "video/mp4", "video/ogg", "video/quicktime", "video/x-msvideo",
  "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav",
  "audio/aac", "audio/flac",
]);

const ALLOWED_EXTENSIONS = new Set([
  "webm", "mp4", "ogv", "mov", "avi",
  "ogg", "mp3", "wav", "aac", "flac", "m4a",
]);

// Magic byte signatures (first bytes → expected MIME families)
const MAGIC_BYTES: Array<{ hex: string; mime: string[] }> = [
  { hex: "1a45dfa3",  mime: ["video/webm", "audio/webm"] },         // WebM/MKV
  { hex: "000000",    mime: ["video/mp4", "video/quicktime"] },      // MP4/MOV (ftyp box at offset 4)
  { hex: "4f676753",  mime: ["video/ogg", "audio/ogg"] },           // OGG
  { hex: "52494646",  mime: ["audio/wav", "audio/x-wav"] },         // WAV (RIFF)
  { hex: "fffb",      mime: ["audio/mpeg"] },                       // MP3
  { hex: "fff3",      mime: ["audio/mpeg"] },
  { hex: "fff2",      mime: ["audio/mpeg"] },
  { hex: "id3",       mime: ["audio/mpeg"] },
  { hex: "664c6143",  mime: ["audio/flac"] },                       // fLaC
];

// Max 2 GB
const MAX_SIZE_BYTES = 2 * 1024 * 1024 * 1024;

// ── Security validation on upload request ────────────────────────────────────
const RequestUploadSchema = z.object({
  name: z.string().min(1).max(255),
  size: z.number().positive().max(MAX_SIZE_BYTES, "File too large (max 2 GB)"),
  contentType: z.string(),
  label: z.string().optional(),
  recordingType: z.enum(["screen", "screen+audio", "audio", "upload"]).optional(),
  durationSeconds: z.number().int().optional(),
});

// ── POST /recordings/:engId/request-url ──────────────────────────────────────
router.post("/recordings/:engId/request-url", async (req: Request, res: Response) => {
  const engId = parseInt(req.params.engId, 10);
  const parsed = RequestUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid request" });
    return;
  }

  const { name, size, contentType, label, recordingType, durationSeconds } = parsed.data;

  // 1. MIME type allowlist
  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    res.status(415).json({ error: "File type not permitted. Only video and audio files are accepted." });
    return;
  }

  // 2. Extension check
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    res.status(415).json({ error: "File extension not permitted." });
    return;
  }

  // 3. Size check (already via Zod, extra guard)
  if (size > MAX_SIZE_BYTES) {
    res.status(413).json({ error: "File exceeds maximum size of 2 GB." });
    return;
  }

  try {
    const uploadURL = await objectStorage.getObjectEntityUploadURL();
    const objectPath = objectStorage.normalizeObjectEntityPath(uploadURL);

    // Persist metadata immediately — update after upload confirmed
    const [rec] = await db.insert(captureRecordingsTable).values({
      engagementId: engId,
      uploadedByUserId: (req as any).user.id,
      label: label ?? name,
      recordingType: recordingType ?? "upload",
      objectPath,
      mimeType: contentType,
      fileSizeBytes: size,
      durationSeconds: durationSeconds ?? null,
    }).returning();

    res.json({ uploadURL, objectPath, recordingId: rec.id });
  } catch (err) {
    console.error("Error generating upload URL", err);
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

// ── GET /recordings/:engId ───────────────────────────────────────────────────
router.get("/recordings/:engId", async (req: Request, res: Response) => {
  const engId = parseInt(req.params.engId, 10);
  try {
    const rows = await db
      .select()
      .from(captureRecordingsTable)
      .where(eq(captureRecordingsTable.engagementId, engId))
      .orderBy(desc(captureRecordingsTable.createdAt));
    res.json(rows);
  } catch (err) {
    console.error("Error fetching recordings", err);
    res.status(500).json({ error: "Failed to fetch recordings" });
  }
});

// ── DELETE /recordings/:engId/:id ────────────────────────────────────────────
router.delete("/recordings/:engId/:id", async (req: Request, res: Response) => {
  const engId = parseInt(req.params.engId, 10);
  const recId = parseInt(req.params.id, 10);
  try {
    await db
      .delete(captureRecordingsTable)
      .where(and(
        eq(captureRecordingsTable.id, recId),
        eq(captureRecordingsTable.engagementId, engId),
      ));
    res.json({ ok: true });
  } catch (err) {
    console.error("Error deleting recording", err);
    res.status(500).json({ error: "Failed to delete recording" });
  }
});

// ── GET /recordings/:engId/stream/:id ────────────────────────────────────────
// Serve the recording file (proxied through our API so auth is enforced)
router.get("/recordings/:engId/stream/:id", async (req: Request, res: Response) => {
  const engId = parseInt(req.params.engId, 10);
  const recId = parseInt(req.params.id, 10);
  try {
    const [rec] = await db
      .select()
      .from(captureRecordingsTable)
      .where(and(
        eq(captureRecordingsTable.id, recId),
        eq(captureRecordingsTable.engagementId, engId),
      ))
      .limit(1);

    if (!rec) {
      res.status(404).json({ error: "Recording not found" });
      return;
    }

    const objectFile = await objectStorage.getObjectEntityFile(rec.objectPath);
    const response = await objectStorage.downloadObject(objectFile);

    res.status(response.status);
    res.setHeader("Content-Type", rec.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(rec.label)}"`);
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() !== "content-type") res.setHeader(key, value);
    });

    if (response.body) {
      const nodeStream = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (err) {
    if (err instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "File not found in storage" });
      return;
    }
    console.error("Error streaming recording", err);
    res.status(500).json({ error: "Failed to stream recording" });
  }
});

export default router;
