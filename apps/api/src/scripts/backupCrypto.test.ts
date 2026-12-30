import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BACKUP_RETENTION_DAYS,
  assertProductionBackupCredentials,
  decodeStorageBackupBundle,
  decryptBackupBuffer,
  encodeStorageBackupBundle,
  encryptBackupBuffer,
  parseBackupEncryptionKey,
  parseOffsiteBackupConfig,
  pruneExpiredBackups,
  retentionDaysSchema,
  sha256Hex,
  type BackupManifest,
} from './backupCrypto.js';

describe('Backup Encryption, Binary S3 Bundle & DP-05 Retention (TASK-014)', () => {
  it('encrypts and decrypts backup payloads with AES-256-GCM and detects tampering or wrong key', () => {
    const keyHex = randomBytes(32).toString('hex');
    const key = parseBackupEncryptionKey(keyHex);
    const wrongKey = parseBackupEncryptionKey(randomBytes(32).toString('base64'));
    const plaintext = Buffer.from('CREATE TABLE test (id INT); -- synthetic dump', 'utf8');

    const encrypted = encryptBackupBuffer(plaintext, key);
    expect(encrypted.includes(plaintext)).toBe(false);

    const decrypted = decryptBackupBuffer(encrypted, key);
    expect(decrypted.equals(plaintext)).toBe(true);

    // Wrong key must fail authentication
    expect(() => decryptBackupBuffer(encrypted, wrongKey)).toThrow();

    // Tampering a single byte must fail GCM auth tag verification
    const tampered = Buffer.from(encrypted);
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff;
    expect(() => decryptBackupBuffer(tampered, key)).toThrow();
  });

  it('encodes and decodes binary S3 storage bundles without base64 bloat and detects byte tampering', () => {
    const pdfA = Buffer.from('%PDF-1.4\nsynthetic-pdf-a\n%%EOF', 'latin1');
    const pdfB = Buffer.from('%PDF-1.4\nsynthetic-pdf-b-longer\n%%EOF', 'latin1');

    const encoded = encodeStorageBackupBundle({
      version: 1,
      exportedAt: '2026-12-23T12:00:00.000Z',
      bucket: 'bianchi-finance-documents-test',
      objects: [
        {
          key: '11111111-1111-4111-8111-111111111111.pdf',
          contentType: 'application/pdf',
          sha256: sha256Hex(pdfA),
          sizeBytes: pdfA.length,
          content: pdfA,
        },
        {
          key: '22222222-2222-4222-8222-222222222222.pdf',
          contentType: 'application/pdf',
          sha256: sha256Hex(pdfB),
          sizeBytes: pdfB.length,
          content: pdfB,
        },
      ],
    });

    const decoded = decodeStorageBackupBundle(encoded);
    expect(decoded.objects).toHaveLength(2);
    expect(decoded.objects[0]!.content.equals(pdfA)).toBe(true);
    expect(decoded.objects[1]!.content.equals(pdfB)).toBe(true);

    // Flip last byte of payload -> SHA-256 verification must throw
    const tampered = Buffer.from(encoded);
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0x01;
    expect(() => decodeStorageBackupBundle(tampered)).toThrow(/checksum/i);
  });

  it('rejects invalid encryption keys, invalid retention days, and local dev credentials in production', () => {
    expect(() => parseBackupEncryptionKey(undefined)).toThrow(/BACKUP_ENCRYPTION_KEY/);
    expect(() => parseBackupEncryptionKey('short-key')).toThrow(/32-byte/);
    expect(() => retentionDaysSchema.parse('0')).toThrow();
    expect(() => retentionDaysSchema.parse('30d')).toThrow();
    expect(() =>
      assertProductionBackupCredentials({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance',
      }),
    ).toThrow(/Production backups/);
    expect(() =>
      assertProductionBackupCredentials({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://prod:strongpass@db.internal:5432/bianchi_finance',
        objectStorageEndpoint: 'http://storage.public.example.com:9000',
      }),
    ).toThrow(/HTTPS.*OBJECT_STORAGE_ENDPOINT/);

    expect(() =>
      assertProductionBackupCredentials({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://prod:strongpass@postgres:5432/bianchi_finance',
        objectStorageEndpoint: 'http://minio:9000',
        objectStorageAccessKeyId: 'bianchi_minio',
        objectStorageSecretAccessKey: 'StrongMinioSecret123!',
      }),
    ).toThrow(/OBJECT_STORAGE_ACCESS_KEY_ID/);

    // Internal Docker Compose MinIO endpoint over HTTP is allowed in production (ADR-0009 / Issue #37)
    expect(() =>
      assertProductionBackupCredentials({
        nodeEnv: 'production',
        databaseUrl: 'postgresql://prod:strongpass@postgres:5432/bianchi_finance',
        objectStorageEndpoint: 'http://minio:9000',
        objectStorageAccessKeyId: 'prod_minio_user',
        objectStorageSecretAccessKey: 'StrongMinioSecret123!',
      }),
    ).not.toThrow();

    // Off-site backup configuration validation
    expect(parseOffsiteBackupConfig({}, 'production')).toBeNull();
    expect(() =>
      parseOffsiteBackupConfig(
        {
          BACKUP_OFFSITE_BUCKET: 'offsite-bucket',
          BACKUP_OFFSITE_ENDPOINT: 'http://offsite.example.com',
          BACKUP_OFFSITE_ACCESS_KEY_ID: 'key',
          BACKUP_OFFSITE_SECRET_ACCESS_KEY: 'secret',
        },
        'production',
      ),
    ).toThrow(/HTTPS/);
    expect(
      parseOffsiteBackupConfig(
        {
          BACKUP_OFFSITE_BUCKET: 'offsite-bucket',
          BACKUP_OFFSITE_ENDPOINT: 'https://r2.example.com',
          BACKUP_OFFSITE_REGION: 'auto',
          BACKUP_OFFSITE_PREFIX: '/prod/',
          BACKUP_OFFSITE_ACCESS_KEY_ID: 'key',
          BACKUP_OFFSITE_SECRET_ACCESS_KEY: 'secret',
        },
        'production',
      ),
    ).toEqual({
      bucket: 'offsite-bucket',
      endpoint: 'https://r2.example.com',
      region: 'auto',
      prefix: 'prod',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    });
  });

  it('prunes both legacy s3-*.bundle.enc and new storage-*.bundle.enc backups older than 30 days while preserving recent ones (DP-05, #37)', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'bianchi-backup-retention-'));
    try {
      const now = new Date('2026-12-23T12:00:00.000Z');
      const oldDate = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000);
      const recentDate = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);

      const makeManifest = (stamp: string, createdAt: Date, storagePrefix: 's3' | 'storage'): BackupManifest => ({
        version: 1,
        createdAt: createdAt.toISOString(),
        retentionDays: DEFAULT_BACKUP_RETENTION_DAYS,
        expiresAt: new Date(createdAt.getTime() + DEFAULT_BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString(),
        algorithm: 'aes-256-gcm',
        database: {
          filename: `pg-${stamp}.sql.enc`,
          sha256: sha256Hex(Buffer.from(stamp)),
          encryptedBytes: 100,
          plaintextBytes: 60,
          tableCounts: { users: 1 },
        },
        storage: {
          filename: `${storagePrefix}-${stamp}.bundle.enc`,
          sha256: sha256Hex(Buffer.from(stamp)),
          encryptedBytes: 100,
          plaintextBytes: 60,
          objectCount: 0,
        },
      });

      const oldLegacyManifest = makeManifest('old-legacy', oldDate, 's3');
      const recentManifest = makeManifest('recent', recentDate, 'storage');

      await writeFile(path.join(tempDir, 'pg-old-legacy.sql.enc'), 'old-pg');
      await writeFile(path.join(tempDir, 's3-old-legacy.bundle.enc'), 'old-s3');
      await writeFile(path.join(tempDir, 'manifest-old-legacy.json'), JSON.stringify(oldLegacyManifest, null, 2));

      await writeFile(path.join(tempDir, 'pg-recent.sql.enc'), 'recent-pg');
      await writeFile(path.join(tempDir, 'storage-recent.bundle.enc'), 'recent-storage');
      await writeFile(path.join(tempDir, 'manifest-recent.json'), JSON.stringify(recentManifest, null, 2));

      const result = await pruneExpiredBackups(tempDir, DEFAULT_BACKUP_RETENTION_DAYS, now);
      expect(result.prunedManifests).toEqual(['manifest-old-legacy.json']);

      const remaining = (await readdir(tempDir)).sort();
      expect(remaining).toEqual(['manifest-recent.json', 'pg-recent.sql.enc', 'storage-recent.bundle.enc']);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
