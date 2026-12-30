import type { Pool } from 'pg';

const SAFE_PG_IDENTIFIER = /^[a-z][a-z0-9_]{0,62}$/;

export const RLS_PROTECTED_TABLES = [
  'accounts',
  'cards',
  'statements',
  'categories',
  'installment_purchases',
  'expense_adjustments',
  'imported_documents',
  'import_batches',
  'import_batch_items',
  'idempotency_keys',
  'transactions',
  'transaction_shares',
  'settlements',
  'audit',
] as const;

export interface RuntimeRoleProvisionConfig {
  roleName: string;
  password: string;
  databaseName: string;
}

export interface RuntimeRoleStatus {
  roleName: string;
  isSuperuser: boolean;
  canBypassRls: boolean;
}

export function assertSafePgIdentifier(identifier: string, label: string): string {
  if (!SAFE_PG_IDENTIFIER.test(identifier)) {
    throw new Error(`Invalid PostgreSQL ${label} identifier: must match ${SAFE_PG_IDENTIFIER.source}.`);
  }
  return identifier;
}

function escapeSqlLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function extractRuntimeRoleFromUrls(params: {
  migrationUrl: string;
  runtimeUrl: string;
  explicitRoleName?: string;
  explicitPassword?: string;
}): RuntimeRoleProvisionConfig | null {
  const migrationParsed = new URL(params.migrationUrl);
  const runtimeParsed = new URL(params.runtimeUrl);

  const migrationUser = decodeURIComponent(migrationParsed.username);
  const runtimeUser = params.explicitRoleName ?? decodeURIComponent(runtimeParsed.username);
  const runtimePassword = params.explicitPassword ?? decodeURIComponent(runtimeParsed.password);
  const databaseName = decodeURIComponent(migrationParsed.pathname.replace(/^\//, ''));

  if (!runtimeUser || !databaseName) {
    return null;
  }

  // Only provision a dedicated runtime role when it differs from the migration/owner role.
  if (runtimeUser === migrationUser) {
    return null;
  }

  if (!runtimePassword) {
    throw new Error(`Runtime database role "${runtimeUser}" requires a password to be provisioned.`);
  }

  return {
    roleName: assertSafePgIdentifier(runtimeUser, 'runtime role'),
    password: runtimePassword,
    databaseName: assertSafePgIdentifier(databaseName, 'database'),
  };
}

/**
 * Idempotently creates/updates the non-privileged PostgreSQL runtime role (NOSUPERUSER, NOBYPASSRLS)
 * and grants minimum DML privileges on `public` plus queue ownership/DDL privileges on `pgboss`.
 */
export async function ensureRuntimeRlsRole(pool: Pool, config: RuntimeRoleProvisionConfig): Promise<void> {
  const roleIdent = `"${assertSafePgIdentifier(config.roleName, 'runtime role')}"`;
  const dbIdent = `"${assertSafePgIdentifier(config.databaseName, 'database')}"`;
  const roleLiteral = escapeSqlLiteral(config.roleName);
  const passwordLiteral = escapeSqlLiteral(config.password);

  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${roleLiteral}) THEN
        EXECUTE format(
          'CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION PASSWORD %L',
          ${roleLiteral},
          ${passwordLiteral}
        );
      ELSE
        EXECUTE format(
          'ALTER ROLE %I WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION PASSWORD %L',
          ${roleLiteral},
          ${passwordLiteral}
        );
      END IF;
    END
    $$;
  `);

  // Minimum privileges on database and public schema (no DDL / CREATE on public).
  await pool.query(`REVOKE CREATE ON SCHEMA public FROM ${roleIdent};`);
  await pool.query(`GRANT CONNECT, TEMPORARY ON DATABASE ${dbIdent} TO ${roleIdent};`);
  await pool.query(`GRANT USAGE ON SCHEMA public TO ${roleIdent};`);
  await pool.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${roleIdent};`);
  await pool.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${roleIdent};`);
  await pool.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO ${roleIdent};`);
  await pool.query(
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${roleIdent};`,
  );
  await pool.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${roleIdent};`);
  await pool.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO ${roleIdent};`);

  // Dedicated schema for pg-boss async PDF extraction queue (#21): allow runtime role to manage queue tables
  // without granting DDL privileges on `public` or `SUPERUSER` on the cluster.
  await pool.query(`CREATE SCHEMA IF NOT EXISTS "pgboss" AUTHORIZATION ${roleIdent};`);
  await pool.query(`ALTER SCHEMA "pgboss" OWNER TO ${roleIdent};`);
  await pool.query(`GRANT USAGE, CREATE ON SCHEMA "pgboss" TO ${roleIdent};`);
  await pool.query(`
    DO $$
    DECLARE
      rec record;
    BEGIN
      FOR rec IN SELECT tablename FROM pg_tables WHERE schemaname = 'pgboss' LOOP
        EXECUTE format('ALTER TABLE pgboss.%I OWNER TO %I', rec.tablename, ${roleLiteral});
      END LOOP;
      FOR rec IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'pgboss' LOOP
        EXECUTE format('ALTER SEQUENCE pgboss.%I OWNER TO %I', rec.sequencename, ${roleLiteral});
      END LOOP;
      FOR rec IN
        SELECT t.typname
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'pgboss' AND t.typtype IN ('e', 'd')
      LOOP
        EXECUTE format('ALTER TYPE pgboss.%I OWNER TO %I', rec.typname, ${roleLiteral});
      END LOOP;
      FOR rec IN
        SELECT p.oid::regprocedure::text AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'pgboss'
      LOOP
        EXECUTE format('ALTER FUNCTION %s OWNER TO %I', rec.sig, ${roleLiteral});
      END LOOP;
    END
    $$;
  `);
  await pool.query(`GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA "pgboss" TO ${roleIdent};`);
  await pool.query(`GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA "pgboss" TO ${roleIdent};`);
  await pool.query(`GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA "pgboss" TO ${roleIdent};`);
}

export async function inspectCurrentDatabaseRole(pool: Pool): Promise<RuntimeRoleStatus> {
  const result = await pool.query<{
    rolname: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
  }>(`SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`);

  const row = result.rows[0];
  if (!row) {
    throw new Error('Could not resolve current PostgreSQL role from pg_roles.');
  }

  return {
    roleName: row.rolname,
    isSuperuser: Boolean(row.rolsuper),
    canBypassRls: Boolean(row.rolbypassrls),
  };
}

/**
 * Verifies that the connected PostgreSQL role cannot bypass Row-Level Security (NOSUPERUSER + NOBYPASSRLS).
 */
export async function assertRuntimeRoleEnforcesRls(pool: Pool): Promise<RuntimeRoleStatus> {
  const status = await inspectCurrentDatabaseRole(pool);
  if (status.isSuperuser || status.canBypassRls) {
    throw new Error(
      `PostgreSQL runtime role "${status.roleName}" has elevated privileges (rolsuper=${status.isSuperuser}, rolbypassrls=${status.canBypassRls}) that bypass Row-Level Security. Configure DATABASE_URL with a dedicated NOSUPERUSER NOBYPASSRLS role.`,
    );
  }
  return status;
}
