import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import {
  BACKUP_TRACKED_TABLES,
  MANIFEST_FILENAME_PATTERN,
  assertProductionBackupCredentials,
  backupManifestSchema,
  decodeStorageBackupBundle,
  decryptBackupBuffer,
  parseBackupEncryptionKey,
  resolveBackupDir,
  sha256Hex,
} from './backupCrypto.js';
import { queryAllTrackedTableCounts, restorePostgresSql } from './pgCli.js';

async function resolveManifestPath(backupDir: string, explicitPath?: string): Promise<string> {
  if (explicitPath) {
    const baseDir = process.env.INIT_CWD || process.cwd();
    return path.resolve(baseDir, explicitPath);
  }
  const entries = (await readdir(backupDir))
    .filter((name) => MANIFEST_FILENAME_PATTERN.test(name))
    .sort();
  const latest = entries[entries.length - 1];
  if (!latest) {
    throw new Error(`No backup manifest found in ${backupDir}.`);
  }
  return path.join(backupDir, latest);
}

async function main() {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const key = parseBackupEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);
  const backupDir = resolveBackupDir();
  const manifestPath = await resolveManifestPath(backupDir, process.env.BACKUP_MANIFEST);
  const dockerContainer = process.env.PG_DOCKER_CONTAINER || undefined;

  const adminDatabaseUrl =
    process.env.RESTORE_ADMIN_DATABASE_URL ??
    'postgresql://bianchi:change_me_local_only@localhost:5432/postgres';

  assertProductionBackupCredentials({
    nodeEnv,
    databaseUrl: adminDatabaseUrl,
  });

  const manifest = backupManifestSchema.parse(JSON.parse(await readFile(manifestPath, 'utf8')));
  const manifestDir = path.dirname(manifestPath);

  // 1) Verify checksum and decrypt database dump
  const pgEncPath = path.join(manifestDir, manifest.database.filename);
  const pgEncrypted = await readFile(pgEncPath);
  if (sha256Hex(pgEncrypted) !== manifest.database.sha256) {
    throw new Error('Encrypted database backup SHA-256 mismatch.');
  }
  const pgSql = decryptBackupBuffer(pgEncrypted, key);

  // 2) Verify checksum, decrypt binary S3 bundle, and validate every object SHA-256
  const s3EncPath = path.join(manifestDir, manifest.storage.filename);
  const s3Encrypted = await readFile(s3EncPath);
  if (sha256Hex(s3Encrypted) !== manifest.storage.sha256) {
    throw new Error('Encrypted storage bundle SHA-256 mismatch.');
  }
  const s3Bundle = decodeStorageBackupBundle(decryptBackupBuffer(s3Encrypted, key));
  if (s3Bundle.objects.length !== manifest.storage.objectCount) {
    throw new Error(
      `Storage object count mismatch: manifest=${manifest.storage.objectCount}, bundle=${s3Bundle.objects.length}`,
    );
  }

  // 3) Create isolated temporary PostgreSQL database (strictly ending in _restore_verify)
  const tempDbName = `bianchi_finance_${Date.now()}_restore_verify`;
  if (!/^[a-z0-9_]+_restore_verify$/.test(tempDbName)) {
    throw new Error('Unsafe temporary database name.');
  }

  const adminPool = new Pool({ connectionString: adminDatabaseUrl });
  const targetUrl = new URL(adminDatabaseUrl);
  targetUrl.pathname = `/${tempDbName}`;
  let createdDb = false;

  try {
    await adminPool.query(`CREATE DATABASE "${tempDbName}"`);
    createdDb = true;

    // 4) Restore decrypted SQL dump into the isolated temporary database
    await restorePostgresSql(targetUrl.toString(), pgSql, dockerContainer);

    // 5) Verify exact row-count parity across ALL 15 MVP tables and query all 4 core SQL views
    const verifyPool = new Pool({ connectionString: targetUrl.toString() });
    try {
      const restoredTableCounts = await queryAllTrackedTableCounts(verifyPool);
      const mismatches: string[] = [];

      for (const table of BACKUP_TRACKED_TABLES) {
        const expected = manifest.database.tableCounts[table];
        const actual = restoredTableCounts[table];
        if (expected === undefined || actual !== expected) {
          mismatches.push(`${table}: expected=${expected ?? 'missing'} actual=${actual}`);
        }
      }

      if (mismatches.length > 0) {
        throw new Error(`Restored table count parity mismatch: ${mismatches.join(', ')}`);
      }

      const [
        accountBalancesView,
        effectiveTxView,
        participantBalancesView,
        statementSummariesView,
      ] = await Promise.all([
        verifyPool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM v_account_balances',
        ),
        verifyPool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM v_effective_personal_transactions',
        ),
        verifyPool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM v_participant_balances',
        ),
        verifyPool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM v_statement_summaries',
        ),
      ]);

      console.log(
        JSON.stringify(
          {
            status: 'verified',
            manifestPath,
            isolatedDatabase: tempDbName,
            tableCountParityVerified: true,
            restoredTableCounts,
            coreViewsVerified: {
              v_account_balances: Number(accountBalancesView.rows[0]?.count ?? 0),
              v_effective_personal_transactions: Number(effectiveTxView.rows[0]?.count ?? 0),
              v_participant_balances: Number(participantBalancesView.rows[0]?.count ?? 0),
              v_statement_summaries: Number(statementSummariesView.rows[0]?.count ?? 0),
            },
            storageBundleVerified: {
              objectCount: s3Bundle.objects.length,
              allChecksumsValid: true,
            },
          },
          null,
          2,
        ),
      );
    } finally {
      await verifyPool.end();
    }
  } finally {
    try {
      if (createdDb) {
        await adminPool.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
          [tempDbName],
        );
        await adminPool.query(`DROP DATABASE IF EXISTS "${tempDbName}"`);
      }
    } finally {
      await adminPool.end();
    }
  }
}

main().catch((error) => {
  console.error(
    'Isolated restore verification failed:',
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});
