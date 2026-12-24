import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GetObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { Pool } from 'pg';
import {
  DEFAULT_BACKUP_RETENTION_DAYS,
  assertProductionBackupCredentials,
  backupManifestSchema,
  encodeStorageBackupBundle,
  encryptBackupBuffer,
  parseBackupEncryptionKey,
  pruneExpiredBackups,
  resolveBackupDir,
  retentionDaysSchema,
  sha256Hex,
  type BackupManifest,
  type StorageBackupBundle,
} from './backupCrypto.js';
import { dumpPostgresSql, queryAllTrackedTableCounts } from './pgCli.js';

async function exportPrivateS3Bucket(params: {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}): Promise<StorageBackupBundle> {
  const client = new S3Client({
    region: params.region,
    endpoint: params.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
    },
  });

  try {
    const objects: StorageBackupBundle['objects'] = [];
    let continuationToken: string | undefined;

    do {
      const listRes = await client.send(
        new ListObjectsV2Command({
          Bucket: params.bucket,
          ContinuationToken: continuationToken,
        }),
      );

      for (const item of listRes.Contents ?? []) {
        if (!item.Key) continue;
        const getRes = await client.send(
          new GetObjectCommand({
            Bucket: params.bucket,
            Key: item.Key,
          }),
        );
        const content = getRes.Body
          ? Buffer.from(await getRes.Body.transformToByteArray())
          : Buffer.alloc(0);
        objects.push({
          key: item.Key,
          contentType: getRes.ContentType ?? null,
          sha256: sha256Hex(content),
          sizeBytes: content.length,
          content,
        });
      }

      continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
    } while (continuationToken);

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      bucket: params.bucket,
      objects,
    };
  } finally {
    client.destroy();
  }
}

async function main() {
  // Validate all inputs up front before executing dump or writing files.
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const key = parseBackupEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);
  const retentionDays = retentionDaysSchema.parse(
    process.env.BACKUP_RETENTION_DAYS ?? DEFAULT_BACKUP_RETENTION_DAYS,
  );

  const databaseUrl =
    process.env.BACKUP_DATABASE_URL ??
    process.env.DATABASE_URL ??
    'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance';
  const dockerContainer = process.env.PG_DOCKER_CONTAINER || undefined;
  const backupDir = resolveBackupDir();

  const s3Endpoint = process.env.S3_ENDPOINT ?? 'http://localhost:9000';
  const s3Region = process.env.S3_REGION ?? 'us-east-1';
  const s3Bucket =
    process.env.BACKUP_S3_BUCKET ?? process.env.S3_BUCKET ?? 'bianchi-finance-documents';
  const s3AccessKeyId = process.env.S3_ACCESS_KEY_ID ?? 'bianchi_minio';
  const s3SecretAccessKey = process.env.S3_SECRET_ACCESS_KEY ?? 'change_me_local_minio_only';

  assertProductionBackupCredentials({
    nodeEnv,
    databaseUrl,
    s3Endpoint,
    s3AccessKeyId,
    s3SecretAccessKey,
  });

  await mkdir(backupDir, { recursive: true });

  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');

  const sourcePool = new Pool({ connectionString: databaseUrl });
  let tableCounts: Record<string, number>;
  let pgPlaintext: Buffer;
  try {
    tableCounts = await queryAllTrackedTableCounts(sourcePool);
    pgPlaintext = await dumpPostgresSql(databaseUrl, dockerContainer);
  } finally {
    await sourcePool.end();
  }

  const pgEncrypted = encryptBackupBuffer(pgPlaintext, key);
  const pgFilename = `pg-${stamp}.sql.enc`;
  await writeFile(path.join(backupDir, pgFilename), pgEncrypted);

  const s3Bundle = await exportPrivateS3Bucket({
    endpoint: s3Endpoint,
    region: s3Region,
    bucket: s3Bucket,
    accessKeyId: s3AccessKeyId,
    secretAccessKey: s3SecretAccessKey,
  });
  const s3Plaintext = encodeStorageBackupBundle(s3Bundle);
  const s3Encrypted = encryptBackupBuffer(s3Plaintext, key);
  const s3Filename = `s3-${stamp}.bundle.enc`;
  await writeFile(path.join(backupDir, s3Filename), s3Encrypted);

  const manifest: BackupManifest = backupManifestSchema.parse({
    version: 1,
    createdAt: now.toISOString(),
    retentionDays,
    expiresAt: new Date(now.getTime() + retentionDays * 24 * 60 * 60 * 1000).toISOString(),
    algorithm: 'aes-256-gcm',
    database: {
      filename: pgFilename,
      sha256: sha256Hex(pgEncrypted),
      encryptedBytes: pgEncrypted.length,
      plaintextBytes: pgPlaintext.length,
      tableCounts,
    },
    storage: {
      filename: s3Filename,
      sha256: sha256Hex(s3Encrypted),
      encryptedBytes: s3Encrypted.length,
      plaintextBytes: s3Plaintext.length,
      objectCount: s3Bundle.objects.length,
    },
  });

  const manifestFilename = `manifest-${stamp}.json`;
  const manifestPath = path.join(backupDir, manifestFilename);
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  const pruned = await pruneExpiredBackups(backupDir, retentionDays, now);

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        manifestPath,
        createdAt: manifest.createdAt,
        expiresAt: manifest.expiresAt,
        retentionDays,
        databaseEncryptedBytes: manifest.database.encryptedBytes,
        sourceTableCounts: tableCounts,
        storageObjectCount: manifest.storage.objectCount,
        storageEncryptedBytes: manifest.storage.encryptedBytes,
        prunedManifestsCount: pruned.prunedManifests.length,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error('Encrypted backup failed:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
