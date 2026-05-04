import {
  CopyObjectCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const ACL_POLICY_METADATA_KEY = "acl-policy";

const R2_ENDPOINT = process.env.S3_ENDPOINT;
const R2_ACCESS_KEY = process.env.S3_ACCESS_KEY_ID;
const R2_SECRET_KEY = process.env.S3_SECRET_ACCESS_KEY;

if (!R2_ENDPOINT || !R2_ACCESS_KEY || !R2_SECRET_KEY) {
  throw new Error(
    "S3_ENDPOINT, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY must be set " +
      "(Cloudflare R2 credentials)."
  );
}

const objectStorageClient = new S3Client({
  region: "auto",
  endpoint: R2_ENDPOINT,
  credentials: {
    accessKeyId: R2_ACCESS_KEY,
    secretAccessKey: R2_SECRET_KEY,
  },
});

export type R2ObjectRef = {
  bucket: string;
  key: string;
};

// Can be flexibly defined according to the use case.
//
// Examples:
// - USER_LIST: the users from a list stored in the database;
// - EMAIL_DOMAIN: the users whose email is in a specific domain;
// - GROUP_MEMBER: the users who are members of a specific group;
// - SUBSCRIBER: the users who are subscribers of a specific service / content
//   creator.
export enum ObjectAccessGroupType {}

export interface ObjectAccessGroup {
  type: ObjectAccessGroupType;
  id: string;
}

export enum ObjectPermission {
  READ = "read",
  WRITE = "write",
}

export interface ObjectAclRule {
  group: ObjectAccessGroup;
  permission: ObjectPermission;
}

// Stored as R2/S3 user metadata under "acl-policy".
export interface ObjectAclPolicy {
  owner: string;
  visibility: "public" | "private";
  aclRules?: Array<ObjectAclRule>;
}

function isPermissionAllowed(
  requested: ObjectPermission,
  granted: ObjectPermission
): boolean {
  if (requested === ObjectPermission.READ) {
    return [ObjectPermission.READ, ObjectPermission.WRITE].includes(granted);
  }

  return granted === ObjectPermission.WRITE;
}

abstract class BaseObjectAccessGroup implements ObjectAccessGroup {
  constructor(
    public readonly type: ObjectAccessGroupType,
    public readonly id: string
  ) {}

  public abstract hasMember(userId: string): Promise<boolean>;
}

function createObjectAccessGroup(
  group: ObjectAccessGroup
): BaseObjectAccessGroup {
  switch (group.type) {
    // Implement per access group type, e.g.:
    // case "USER_LIST":
    //   return new UserListAccessGroup(group.id);
    default:
      throw new Error(`Unknown access group type: ${group.type}`);
  }
}

export async function setObjectAclPolicy(
  objectFile: R2ObjectRef,
  aclPolicy: ObjectAclPolicy
): Promise<void> {
  const head = await getObjectHead(objectFile);

  const metadata: Record<string, string> = {
    ...(head.Metadata ?? {}),
    [ACL_POLICY_METADATA_KEY]: JSON.stringify(aclPolicy),
  };

  // S3/R2 metadata cannot be changed directly in-place.
  // The safe pattern is a self-copy with MetadataDirective: "REPLACE".
  await objectStorageClient.send(
    new CopyObjectCommand({
      Bucket: objectFile.bucket,
      Key: objectFile.key,
      CopySource: encodeCopySource(objectFile.bucket, objectFile.key),
      MetadataDirective: "REPLACE",
      Metadata: metadata,

      // Preserve common object headers while replacing metadata.
      ContentType: head.ContentType,
      CacheControl: head.CacheControl,
      ContentDisposition: head.ContentDisposition,
      ContentEncoding: head.ContentEncoding,
      ContentLanguage: head.ContentLanguage,
      Expires: head.Expires,
    })
  );
}

export async function getObjectAclPolicy(
  objectFile: R2ObjectRef
): Promise<ObjectAclPolicy | null> {
  const head = await getObjectHead(objectFile);
  const metadata = head.Metadata ?? {};

  const rawPolicy =
    metadata[ACL_POLICY_METADATA_KEY] ??
    metadata["aclpolicy"] ??
    metadata["custom:aclpolicy"];

  if (!rawPolicy) {
    return null;
  }

  return JSON.parse(rawPolicy) as ObjectAclPolicy;
}

export async function canAccessObject({
  userId,
  objectFile,
  requestedPermission,
}: {
  userId?: string;
  objectFile: R2ObjectRef;
  requestedPermission: ObjectPermission;
}): Promise<boolean> {
  const aclPolicy = await getObjectAclPolicy(objectFile);

  if (!aclPolicy) {
    return false;
  }

  if (
    aclPolicy.visibility === "public" &&
    requestedPermission === ObjectPermission.READ
  ) {
    return true;
  }

  if (!userId) {
    return false;
  }

  if (aclPolicy.owner === userId) {
    return true;
  }

  for (const rule of aclPolicy.aclRules || []) {
    const accessGroup = createObjectAccessGroup(rule.group);

    if (
      (await accessGroup.hasMember(userId)) &&
      isPermissionAllowed(requestedPermission, rule.permission)
    ) {
      return true;
    }
  }

  return false;
}

async function getObjectHead(objectFile: R2ObjectRef) {
  try {
    return await objectStorageClient.send(
      new HeadObjectCommand({
        Bucket: objectFile.bucket,
        Key: objectFile.key,
      })
    );
  } catch (err: any) {
    if (err.name === "NotFound" || err.$metadata?.httpStatusCode === 404) {
      throw new Error(`Object not found: ${objectFile.key}`);
    }

    throw err;
  }
}

function encodeCopySource(bucket: string, key: string): string {
  const encodedKey = key
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");

  return `${bucket}/${encodedKey}`;
}