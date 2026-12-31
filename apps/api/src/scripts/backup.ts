import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Pool } from 'pg';
import {
  DEFAULT_BACKUP_RETENTION_DAYS,
  assertProductionBackupCredentials,
  backupManifestSchema,
  encodeStorageBackupBundle,
  encryptBackupBuffer,
  parseBackupEncryptionKey,
  parseOffsiteBackupConfig,
  pruneExpiredBackups,
  resolveBackupDir,
  retentionDaysSchema,
  sha256Hex,
  type BackupManifest,
  type OffsiteBackupConfig,
  type StorageBackupBundle,
} from './backupCrypto.js';
import { BackupMonitor, parseBackupMonitoringConfig } from './backupMonitoring.js';
import { dumpPostgresSql, queryAllTrackedTableCounts } from './pgCli.js';
import { sanitizeErrorSummary } from '../shared/infrastructure/observability/sanitization.js';

async function exportPrivateObjectStorageBucket(params: {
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
      let listRes;
      try {
        listRes = await client.send(
          new ListObjectsV2Command({
            Bucket: params.bucket,
            ContinuationToken: continuationToken,
          }),
        );
      } catch (error) {
        const err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
        if (err?.name === 'NoSuchBucket' || err?.Code === 'NoSuchBucket' || err?.$metadata?.httpStatusCode === 404) {
          // Clean installation before the first PDF upload creates the bucket lazily.
          return {
            version: 1,
            exportedAt: new Date().toISOString(),
            bucket: params.bucket,
            objects: [],
          };
        }
        throw error;
      }

      for (const item of listRes.Contents ?? []) {
        if (!item.Key) continue;
        const getRes = await client.send(
          new GetObjectCommand({
            Bucket: params.bucket,
            Key: item.Key,
          }),
        );
        const content = getRes.Body ? Buffer.from(await getRes.Body.transformToByteArray()) : Buffer.alloc(0);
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

async function uploadEncryptedArtifactsOffsite(
  config: OffsiteBackupConfig,
  artifacts: Array<{ filename: string; body: Buffer; contentType: string }>,
): Promise<string[]> {
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  try {
    const uploadedKeys: string[] = [];
    for (const artifact of artifacts) {
      const key = config.prefix ? `${config.prefix}/${artifact.filename}` : artifact.filename;
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: artifact.body,
          ContentType: artifact.contentType,
        }),
      );
      uploadedKeys.push(key);
    }
    return uploadedKeys;
  } finally {
    client.destroy();
  }
}

async function main() {
  const startedAtMs = Date.now();
  const nodeEnv = process.env.NODE_ENV ?? 'development';

  // Parse monitoring config first so even validation/startup failures can emit alerts & /fail pings (#17).
  const monitoringConfig = parseBackupMonitoringConfig(process.env, nodeEnv);
  const monitor = new BackupMonitor(monitoringConfig, {
    onWarning: (message, error) => {
      const detail = error ? `: ${sanitizeErrorSummary(error).message}` : '';
      console.warn(`[backup-monitor] ${message}${detail}`);
    },
  });

  await monitor.notifyStart();

  try {
    // Validate all inputs up front before executing dump or writing files.
    const key = parseBackupEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);
    const retentionDays = retentionDaysSchema.parse(process.env.BACKUP_RETENTION_DAYS ?? DEFAULT_BACKUP_RETENTION_DAYS);
    const offsiteConfig = parseOffsiteBackupConfig(process.env, nodeEnv);

    const databaseUrl =
      process.env.BACKUP_DATABASE_URL ??
      process.env.DATABASE_MIGRATION_URL ??
      process.env.DATABASE_URL ??
      'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance';
    const dockerContainer = process.env.PG_DOCKER_CONTAINER || undefined;
    const backupDir = resolveBackupDir();

    const objectStorageEndpoint = process.env.OBJECT_STORAGE_ENDPOINT ?? 'http://localhost:9000';
    const objectStorageRegion = process.env.OBJECT_STORAGE_REGION ?? 'us-east-1';
    const objectStorageBucket =
      process.env.BACKUP_OBJECT_STORAGE_BUCKET ?? process.env.OBJECT_STORAGE_BUCKET ?? 'bianchi-finance-documents';
    const objectStorageAccessKeyId = process.env.OBJECT_STORAGE_ACCESS_KEY_ID ?? 'bianchi_minio';
    const objectStorageSecretAccessKey = process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY ?? 'change_me_local_minio_only';

    assertProductionBackupCredentials({
      nodeEnv,
      databaseUrl,
      objectStorageEndpoint,
      objectStorageAccessKeyId,
      objectStorageSecretAccessKey,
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

    const storageBundle = await exportPrivateObjectStorageBucket({
      endpoint: objectStorageEndpoint,
      region: objectStorageRegion,
      bucket: objectStorageBucket,
      accessKeyId: objectStorageAccessKeyId,
      secretAccessKey: objectStorageSecretAccessKey,
    });
    const storagePlaintext = encodeStorageBackupBundle(storageBundle);
    const storageEncrypted = encryptBackupBuffer(storagePlaintext, key);
    const storageFilename = `storage-${stamp}.bundle.enc`;
    await writeFile(path.join(backupDir, storageFilename), storageEncrypted);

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
        filename: storageFilename,
        sha256: sha256Hex(storageEncrypted),
        encryptedBytes: storageEncrypted.length,
        plaintextBytes: storagePlaintext.length,
        objectCount: storageBundle.objects.length,
      },
    });

    const manifestFilename = `manifest-${stamp}.json`;
    const manifestPath = path.join(backupDir, manifestFilename);
    const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
    await writeFile(manifestPath, manifestBuffer);

    let offsiteUploadedKeys: string[] = [];
    if (offsiteConfig) {
      offsiteUploadedKeys = await uploadEncryptedArtifactsOffsite(offsiteConfig, [
        { filename: pgFilename, body: pgEncrypted, contentType: 'application/octet-stream' },
        { filename: storageFilename, body: storageEncrypted, contentType: 'application/octet-stream' },
        { filename: manifestFilename, body: manifestBuffer, contentType: 'application/json' },
      ]);
    }

    const pruned = await pruneExpiredBackups(backupDir, retentionDays, now);
    const durationMs = Date.now() - startedAtMs;

    const heartbeatSent = await monitor.notifySuccess({
      durationMs,
      storageObjectCount: manifest.storage.objectCount,
      offsiteUploaded: offsiteUploadedKeys.length > 0,
    });

    console.log(
      JSON.stringify(
        {
          status: 'ok',
          manifestPath,
          createdAt: manifest.createdAt,
          expiresAt: manifest.expiresAt,
          retentionDays,
          durationMs,
          databaseEncryptedBytes: manifest.database.encryptedBytes,
          sourceTableCounts: tableCounts,
          storageObjectCount: manifest.storage.objectCount,
          storageEncryptedBytes: manifest.storage.encryptedBytes,
          offsiteUploaded: offsiteUploadedKeys.length > 0,
          offsiteUploadedKeys,
          prunedManifestsCount: pruned.prunedManifests.length,
          heartbeatSent,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    await monitor.notifyFailure(error);
    throw error;
  } finally {
    await monitor.close(3_000);
  }
}

main().catch((error) => {
  const safe = sanitizeErrorSummary(error);
  console.error('Encrypted backup failed:', `${safe.name}: ${safe.message}`);
  process.exit(1);
});
