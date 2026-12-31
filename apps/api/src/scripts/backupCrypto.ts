import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { readdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { isPrivateInternalEndpoint } from '../config/networkUtils.js';

export const BACKUP_ENCRYPTION_MAGIC = Buffer.from('BFBK01', 'ascii'); // 6 bytes
export const STORAGE_BUNDLE_MAGIC = Buffer.from('BFSB01', 'ascii'); // 6 bytes
export const BACKUP_IV_LENGTH = 12; // 96-bit GCM nonce
export const BACKUP_AUTH_TAG_LENGTH = 16; // 128-bit GCM auth tag
export const DEFAULT_BACKUP_RETENTION_DAYS = 30; // DP-05
export const MANIFEST_FILENAME_PATTERN = /^manifest-.+\.json$/;

export const BACKUP_TRACKED_TABLES = [
  'users',
  'sessions',
  'auth_action_tokens',
  'accounts',
  'cards',
  'statements',
  'categories',
  'installment_purchases',
  'transactions',
  'imported_documents',
  'import_batches',
  'import_batch_items',
  'transaction_shares',
  'audit',
  'settlements',
  'expense_adjustments',
] as const;

export type BackupTrackedTable = (typeof BACKUP_TRACKED_TABLES)[number];

const safeFilenameSchema = z
  .string()
  .min(1)
  .refine((name) => path.basename(name) === name && !name.includes('..'), {
    message: 'Artifact filename must not contain path separators or traversal.',
  });

const sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/i, 'Invalid SHA-256 hex digest.');

const backupArtifactMetaSchema = z.object({
  filename: safeFilenameSchema,
  sha256: sha256HexSchema,
  encryptedBytes: z.number().int().nonnegative(),
  plaintextBytes: z.number().int().nonnegative(),
});

export const backupManifestSchema = z.object({
  version: z.literal(1),
  createdAt: z.string().datetime(),
  retentionDays: z.number().int().positive(),
  expiresAt: z.string().datetime(),
  algorithm: z.literal('aes-256-gcm'),
  database: backupArtifactMetaSchema.extend({
    tableCounts: z.record(z.string(), z.number().int().nonnegative()),
  }),
  storage: backupArtifactMetaSchema.extend({
    objectCount: z.number().int().nonnegative(),
  }),
});

export type BackupManifest = z.infer<typeof backupManifestSchema>;

const storageBundleHeaderSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().datetime(),
  bucket: z.string().min(1),
  objectCount: z.number().int().nonnegative(),
});

const storageEntryHeaderSchema = z.object({
  key: z.string().min(1),
  contentType: z.string().nullable(),
  sha256: sha256HexSchema,
  sizeBytes: z.number().int().nonnegative(),
});

export interface StorageBackupObject {
  key: string;
  contentType: string | null;
  sha256: string;
  sizeBytes: number;
  content: Buffer;
}

export interface StorageBackupBundle {
  version: 1;
  exportedAt: string;
  bucket: string;
  objects: StorageBackupObject[];
}

export const retentionDaysSchema = z.coerce.number().int().min(1).max(3650);

export function resolveBackupDir(rawDir?: string): string {
  const baseDir = process.env.INIT_CWD || process.cwd();
  return path.resolve(baseDir, rawDir ?? process.env.BACKUP_DIR ?? 'backups');
}

export function assertProductionBackupCredentials(params: {
  nodeEnv: string;
  databaseUrl: string;
  objectStorageEndpoint?: string;
  objectStorageAccessKeyId?: string;
  objectStorageSecretAccessKey?: string;
}): void {
  if (params.nodeEnv !== 'production') {
    return;
  }

  if (params.databaseUrl.includes('change_me_local_only') || params.databaseUrl.includes('@localhost')) {
    throw new Error('Production backups must not use local default DATABASE_URL credentials.');
  }

  if (
    params.objectStorageEndpoint &&
    !params.objectStorageEndpoint.startsWith('https://') &&
    !isPrivateInternalEndpoint(params.objectStorageEndpoint)
  ) {
    throw new Error(
      'Production backups require HTTPS (TLS) for OBJECT_STORAGE_ENDPOINT unless pointing to a private/internal network endpoint.',
    );
  }

  if (params.objectStorageAccessKeyId === 'bianchi_minio') {
    throw new Error('Production backups must not use the local default OBJECT_STORAGE_ACCESS_KEY_ID.');
  }

  if (params.objectStorageSecretAccessKey === 'change_me_local_minio_only') {
    throw new Error('Production backups must not use the local default OBJECT_STORAGE_SECRET_ACCESS_KEY.');
  }
}

export interface OffsiteBackupConfig {
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function parseOffsiteBackupConfig(
  source: NodeJS.ProcessEnv = process.env,
  nodeEnv: string = source.NODE_ENV ?? 'development',
): OffsiteBackupConfig | null {
  const bucket = source.BACKUP_OFFSITE_BUCKET?.trim() ?? '';
  if (!bucket) {
    return null;
  }

  const endpoint = source.BACKUP_OFFSITE_ENDPOINT?.trim() ?? '';
  const accessKeyId = source.BACKUP_OFFSITE_ACCESS_KEY_ID?.trim() ?? '';
  const secretAccessKey = source.BACKUP_OFFSITE_SECRET_ACCESS_KEY?.trim() ?? '';
  const region = source.BACKUP_OFFSITE_REGION?.trim() || 'us-east-1';
  const prefix = (source.BACKUP_OFFSITE_PREFIX?.trim() || 'bianchi-finance').replace(/^\/+|\/+$/g, '');

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      'Off-site backup requires BACKUP_OFFSITE_ENDPOINT, BACKUP_OFFSITE_BUCKET, BACKUP_OFFSITE_ACCESS_KEY_ID, and BACKUP_OFFSITE_SECRET_ACCESS_KEY.',
    );
  }

  if (nodeEnv === 'production' && !endpoint.startsWith('https://')) {
    throw new Error('Production off-site backup destination (BACKUP_OFFSITE_ENDPOINT) must use HTTPS (TLS).');
  }

  return {
    endpoint,
    region,
    bucket,
    prefix,
    accessKeyId,
    secretAccessKey,
  };
}

/**
 * Parses BACKUP_ENCRYPTION_KEY as either 64 hex chars (32 bytes) or 44-char base64 (32 bytes).
 */
export function parseBackupEncryptionKey(rawKey: string | undefined): Buffer {
  const trimmed = rawKey?.trim() ?? '';
  if (!trimmed) {
    throw new Error(
      'BACKUP_ENCRYPTION_KEY is required and must be stored separately from database and object storage credentials.',
    );
  }

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  const base64Buf = Buffer.from(trimmed, 'base64');
  if (base64Buf.length === 32 && base64Buf.toString('base64') === trimmed) {
    return base64Buf;
  }

  throw new Error('BACKUP_ENCRYPTION_KEY must be a 32-byte key encoded as 64 hexadecimal characters or base64.');
}

export function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export function encryptBackupBuffer(plaintext: Buffer, key: Buffer): Buffer {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM encryption key must be exactly 32 bytes.');
  }
  const iv = randomBytes(BACKUP_IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv, {
    authTagLength: BACKUP_AUTH_TAG_LENGTH,
  });
  cipher.setAAD(BACKUP_ENCRYPTION_MAGIC);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([BACKUP_ENCRYPTION_MAGIC, iv, authTag, ciphertext]);
}

export function decryptBackupBuffer(encrypted: Buffer, key: Buffer): Buffer {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM decryption key must be exactly 32 bytes.');
  }
  const headerLength = BACKUP_ENCRYPTION_MAGIC.length + BACKUP_IV_LENGTH + BACKUP_AUTH_TAG_LENGTH;
  if (encrypted.length < headerLength) {
    throw new Error('Encrypted backup file is truncated or invalid.');
  }

  const magic = encrypted.subarray(0, BACKUP_ENCRYPTION_MAGIC.length);
  if (!magic.equals(BACKUP_ENCRYPTION_MAGIC)) {
    throw new Error('Unsupported or corrupted backup file header.');
  }

  const ivStart = BACKUP_ENCRYPTION_MAGIC.length;
  const tagStart = ivStart + BACKUP_IV_LENGTH;
  const dataStart = tagStart + BACKUP_AUTH_TAG_LENGTH;

  const iv = encrypted.subarray(ivStart, tagStart);
  const authTag = encrypted.subarray(tagStart, dataStart);
  const ciphertext = encrypted.subarray(dataStart);

  const decipher = createDecipheriv('aes-256-gcm', key, iv, {
    authTagLength: BACKUP_AUTH_TAG_LENGTH,
  });
  decipher.setAAD(BACKUP_ENCRYPTION_MAGIC);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function uint32Frame(payload: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(payload.length, 0);
  return Buffer.concat([len, payload]);
}

/**
 * Encodes an S3/MinIO bucket snapshot as binary length-prefixed frames (no base64/JSON string-length cap).
 * Layout: [6-byte BFSB01][u32 headerLen][UTF-8 JSON header] followed by N x ([u32 entryHeaderLen][UTF-8 entry JSON][raw bytes]).
 */
export function encodeStorageBackupBundle(bundle: StorageBackupBundle): Buffer {
  const headerJson = Buffer.from(
    JSON.stringify({
      version: bundle.version,
      exportedAt: bundle.exportedAt,
      bucket: bundle.bucket,
      objectCount: bundle.objects.length,
    }),
    'utf8',
  );

  const parts: Buffer[] = [STORAGE_BUNDLE_MAGIC, uint32Frame(headerJson)];

  for (const obj of bundle.objects) {
    if (obj.content.length !== obj.sizeBytes) {
      throw new Error(`Object size mismatch for key ${obj.key}`);
    }
    const entryMeta = Buffer.from(
      JSON.stringify({
        key: obj.key,
        contentType: obj.contentType,
        sha256: obj.sha256,
        sizeBytes: obj.sizeBytes,
      }),
      'utf8',
    );
    parts.push(uint32Frame(entryMeta), obj.content);
  }

  return Buffer.concat(parts);
}

export function decodeStorageBackupBundle(buffer: Buffer): StorageBackupBundle {
  if (buffer.length < STORAGE_BUNDLE_MAGIC.length + 4) {
    throw new Error('Storage backup bundle is truncated.');
  }
  const magic = buffer.subarray(0, STORAGE_BUNDLE_MAGIC.length);
  if (!magic.equals(STORAGE_BUNDLE_MAGIC)) {
    throw new Error('Invalid storage backup bundle magic header.');
  }

  let offset = STORAGE_BUNDLE_MAGIC.length;
  const headerLen = buffer.readUInt32BE(offset);
  offset += 4;
  if (offset + headerLen > buffer.length) {
    throw new Error('Storage backup bundle header is truncated.');
  }

  const header = storageBundleHeaderSchema.parse(
    JSON.parse(buffer.subarray(offset, offset + headerLen).toString('utf8')),
  );
  offset += headerLen;

  const objects: StorageBackupObject[] = [];
  for (let i = 0; i < header.objectCount; i += 1) {
    if (offset + 4 > buffer.length) {
      throw new Error(`Storage backup bundle truncated at entry ${i}.`);
    }
    const entryHeaderLen = buffer.readUInt32BE(offset);
    offset += 4;
    if (offset + entryHeaderLen > buffer.length) {
      throw new Error(`Storage backup entry header truncated at index ${i}.`);
    }
    const entryMeta = storageEntryHeaderSchema.parse(
      JSON.parse(buffer.subarray(offset, offset + entryHeaderLen).toString('utf8')),
    );
    offset += entryHeaderLen;

    if (offset + entryMeta.sizeBytes > buffer.length) {
      throw new Error(`Storage backup entry payload truncated for key ${entryMeta.key}.`);
    }
    const content = Buffer.from(buffer.subarray(offset, offset + entryMeta.sizeBytes));
    offset += entryMeta.sizeBytes;

    if (sha256Hex(content) !== entryMeta.sha256) {
      throw new Error(`Storage object checksum verification failed for key ${entryMeta.key}`);
    }

    objects.push({
      key: entryMeta.key,
      contentType: entryMeta.contentType,
      sha256: entryMeta.sha256,
      sizeBytes: entryMeta.sizeBytes,
      content,
    });
  }

  if (offset !== buffer.length) {
    throw new Error('Storage backup bundle has unexpected trailing bytes.');
  }

  return {
    version: header.version,
    exportedAt: header.exportedAt,
    bucket: header.bucket,
    objects,
  };
}

/**
 * Enforces DP-05 rotating retention: deletes manifests and their referenced encrypted artifacts
 * strictly older than `retentionDays` relative to `now`.
 */
export async function pruneExpiredBackups(
  backupDir: string,
  retentionDays: number = DEFAULT_BACKUP_RETENTION_DAYS,
  now: Date = new Date(),
): Promise<{ prunedManifests: string[]; deletedFiles: string[] }> {
  const validRetentionDays = retentionDaysSchema.parse(retentionDays);
  const entries = await readdir(backupDir, { withFileTypes: true });
  const cutoffMs = now.getTime() - validRetentionDays * 24 * 60 * 60 * 1000;

  const prunedManifests: string[] = [];
  const deletedFiles: string[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !MANIFEST_FILENAME_PATTERN.test(entry.name)) {
      continue;
    }

    const manifestPath = path.join(backupDir, entry.name);
    let parsed: BackupManifest;
    try {
      parsed = backupManifestSchema.parse(JSON.parse(await readFile(manifestPath, 'utf8')));
    } catch {
      continue;
    }

    const createdMs = Date.parse(parsed.createdAt);
    if (Number.isNaN(createdMs) || createdMs >= cutoffMs) {
      continue;
    }

    const artifactNames = [parsed.database.filename, parsed.storage.filename];
    for (const artifactName of artifactNames) {
      const artifactPath = path.join(backupDir, artifactName);
      try {
        await unlink(artifactPath);
        deletedFiles.push(artifactName);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw err;
        }
      }
    }

    await unlink(manifestPath);
    prunedManifests.push(entry.name);
    deletedFiles.push(entry.name);
  }

  return { prunedManifests, deletedFiles };
}
