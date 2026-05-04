import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Readable } from "stream";
import { randomUUID } from "crypto";

import {
  type R2ObjectRef,
  ObjectAclPolicy,
  ObjectPermission,
  canAccessObject,
  getObjectAclPolicy,
  setObjectAclPolicy,
} from "./objectAcl";

// ───────────────────────────────────────────────────────────────────
// Cloudflare R2 client — S3-compatible
// ───────────────────────────────────────────────────────────────────

const R2_ENDPOINT = process.env.S3_ENDPOINT;
const R2_ACCESS_KEY = process.env.S3_ACCESS_KEY_ID;
const R2_SECRET_KEY = process.env.S3_SECRET_ACCESS_KEY;
const R2_BUCKET = process.env.S3_BUCKET ?? "actimise-production";

if (!R2_ENDPOINT || !R2_ACCESS_KEY || !R2_SECRET_KEY) {
  throw new Error(
    "S3_ENDPOINT, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY must be set " +
      "(Cloudflare R2 credentials).",
  );
}

export const objectStorageClient = new S3Client({
  region: "auto",
  endpoint: R2_ENDPOINT,
  credentials: {
    accessKeyId: R2_ACCESS_KEY,
    secretAccessKey: R2_SECRET_KEY,
  },
});

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

export class ObjectStorageService {
  constructor() {}

  getPublicObjectSearchPaths(): string[] {
    const pathsStr = process.env.PUBLIC_OBJECT_SEARCH_PATHS || "";

    const paths = Array.from(
      new Set(
        pathsStr
          .split(",")
          .map((path) => stripLeadingSlash(path.trim()))
          .filter((path) => path.length > 0),
      ),
    );

    if (paths.length === 0) {
      throw new Error(
        "PUBLIC_OBJECT_SEARCH_PATHS not set. Provide comma-separated R2 key prefixes, e.g. public.",
      );
    }

    return paths;
  }

  getPrivateObjectDir(): string {
    const dir = stripLeadingSlash(process.env.PRIVATE_OBJECT_DIR || "");

    if (!dir) {
      throw new Error("PRIVATE_OBJECT_DIR not set. Use something like private.");
    }

    return dir;
  }

  async searchPublicObject(filePath: string): Promise<R2ObjectRef | null> {
    const cleanFilePath = stripLeadingSlash(filePath);

    for (const searchPath of this.getPublicObjectSearchPaths()) {
      const fullKey = stripLeadingSlash(`${searchPath}/${cleanFilePath}`);
      const exists = await this.objectExists(R2_BUCKET, fullKey);

      if (exists) {
        return {
          bucket: R2_BUCKET,
          key: fullKey,
        };
      }
    }

    return null;
  }

  async downloadObject(
    objectFile: R2ObjectRef,
    cacheTtlSec: number = 3600,
  ): Promise<Response> {
    const result = await objectStorageClient.send(
      new GetObjectCommand({
        Bucket: objectFile.bucket,
        Key: objectFile.key,
      }),
    );

    if (!result.Body) {
      throw new ObjectNotFoundError();
    }

    const aclPolicy = await getObjectAclPolicy(objectFile);
    const isPublic = aclPolicy?.visibility === "public";

    const headers: Record<string, string> = {
      "Content-Type": result.ContentType ?? "application/octet-stream",
      "Cache-Control": `${
        isPublic ? "public" : "private"
      }, max-age=${cacheTtlSec}`,
    };

    if (result.ContentLength !== undefined) {
      headers["Content-Length"] = String(result.ContentLength);
    }

    const nodeStream = result.Body as Readable;
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new Response(webStream, { headers });
  }

  async getObjectEntityUploadURL(): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectId = randomUUID();
    const key = stripLeadingSlash(`${privateObjectDir}/uploads/${objectId}`);

    const command = new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: key,
    });

    return getSignedUrl(objectStorageClient, command, {
      expiresIn: 900,
    });
  }

  async getObjectEntityFile(objectPath: string): Promise<R2ObjectRef> {
    if (!objectPath.startsWith("/objects/")) {
      throw new ObjectNotFoundError();
    }

    const parts = objectPath.slice(1).split("/");

    if (parts.length < 2) {
      throw new ObjectNotFoundError();
    }

    const entityId = parts.slice(1).join("/");

    let entityDir = this.getPrivateObjectDir();

    if (!entityDir.endsWith("/")) {
      entityDir = `${entityDir}/`;
    }

    const key = stripLeadingSlash(`${entityDir}${entityId}`);
    const exists = await this.objectExists(R2_BUCKET, key);

    if (!exists) {
      throw new ObjectNotFoundError();
    }

    return {
      bucket: R2_BUCKET,
      key,
    };
  }

  normalizeObjectEntityPath(rawPath: string): string {
    const isOldGoogleStorageUrl = rawPath.startsWith(
      "https://storage.googleapis.com/",
    );

    const isR2Url = rawPath.includes(".r2.cloudflarestorage.com/");

    if (!isOldGoogleStorageUrl && !isR2Url) {
      return rawPath;
    }

    let url: URL;

    try {
      url = new URL(rawPath);
    } catch {
      return rawPath;
    }

    const rawKey = stripLeadingSlash(url.pathname);

    const keyWithoutBucket = rawKey.startsWith(`${R2_BUCKET}/`)
      ? rawKey.slice(R2_BUCKET.length + 1)
      : rawKey;

    let objectEntityDir = this.getPrivateObjectDir();

    if (!objectEntityDir.endsWith("/")) {
      objectEntityDir = `${objectEntityDir}/`;
    }

    if (!keyWithoutBucket.startsWith(objectEntityDir)) {
      return `/${keyWithoutBucket}`;
    }

    const entityId = keyWithoutBucket.slice(objectEntityDir.length);

    return `/objects/${entityId}`;
  }

  async trySetObjectEntityAclPolicy(
    rawPath: string,
    aclPolicy: ObjectAclPolicy,
  ): Promise<string> {
    const normalizedPath = this.normalizeObjectEntityPath(rawPath);

    if (!normalizedPath.startsWith("/")) {
      return normalizedPath;
    }

    const objectFile = await this.getObjectEntityFile(normalizedPath);

    await setObjectAclPolicy(objectFile, aclPolicy);

    return normalizedPath;
  }

  async canAccessObjectEntity({
    userId,
    objectFile,
    requestedPermission,
  }: {
    userId?: string;
    objectFile: R2ObjectRef;
    requestedPermission?: ObjectPermission;
  }): Promise<boolean> {
    return canAccessObject({
      userId,
      objectFile,
      requestedPermission: requestedPermission ?? ObjectPermission.READ,
    });
  }

  private async objectExists(bucket: string, key: string): Promise<boolean> {
    try {
      await objectStorageClient.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );

      return true;
    } catch (err: any) {
      if (err.name === "NotFound" || err.$metadata?.httpStatusCode === 404) {
        return false;
      }

      throw err;
    }
  }
}

function stripLeadingSlash(value: string): string {
  return value.startsWith("/") ? value.slice(1) : value;
}