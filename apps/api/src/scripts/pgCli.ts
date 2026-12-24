import { spawn } from 'node:child_process';
import type { Pool } from 'pg';
import { BACKUP_TRACKED_TABLES } from './backupCrypto.js';

interface ParsedPostgresConnection {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
}

function parsePostgresConnection(databaseUrl: string): ParsedPostgresConnection {
  const parsed = new URL(databaseUrl);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!database) {
    throw new Error('PostgreSQL connection URL must include a database name.');
  }
  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port || '5432',
    user: decodeURIComponent(parsed.username || 'postgres'),
    password: decodeURIComponent(parsed.password || ''),
    database,
  };
}

/**
 * Runs pg_dump or psql without ever exposing PGPASSWORD in process CLI arguments (argv).
 * - With Docker: passes `-e PGPASSWORD` (no value) and injects PGPASSWORD only via spawn `env`.
 * - Directly: passes `-h/-p/-U/-d` flags and injects PGPASSWORD only via spawn `env`.
 */
function runPgCli(params: {
  tool: 'pg_dump' | 'psql';
  databaseUrl: string;
  extraArgs: string[];
  dockerContainer?: string;
  stdinBuffer?: Buffer;
}): Promise<Buffer> {
  const conn = parsePostgresConnection(params.databaseUrl);

  const command = params.dockerContainer ? 'docker' : params.tool;
  const args = params.dockerContainer
    ? [
        'exec',
        ...(params.stdinBuffer ? ['-i'] : []),
        '-e',
        'PGPASSWORD',
        params.dockerContainer,
        params.tool,
        '-U',
        conn.user,
        '-d',
        conn.database,
        ...params.extraArgs,
      ]
    : [
        '-h',
        conn.host,
        '-p',
        conn.port,
        '-U',
        conn.user,
        '-d',
        conn.database,
        ...params.extraArgs,
      ];

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PGPASSWORD: conn.password,
  };

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: childEnv,
      stdio: [params.stdinBuffer ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout?.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `${params.tool} exited with code ${code}: ${Buffer.concat(stderrChunks).toString('utf8').trim()}`,
          ),
        );
        return;
      }
      resolve(Buffer.concat(stdoutChunks));
    });

    if (params.stdinBuffer && child.stdin) {
      child.stdin.write(params.stdinBuffer);
      child.stdin.end();
    }
  });
}

export function dumpPostgresSql(databaseUrl: string, dockerContainer?: string): Promise<Buffer> {
  return runPgCli({
    tool: 'pg_dump',
    databaseUrl,
    dockerContainer,
    extraArgs: ['--no-owner', '--no-privileges', '--clean', '--if-exists'],
  });
}

export async function restorePostgresSql(
  targetDatabaseUrl: string,
  sqlBuffer: Buffer,
  dockerContainer?: string,
): Promise<void> {
  await runPgCli({
    tool: 'psql',
    databaseUrl: targetDatabaseUrl,
    dockerContainer,
    extraArgs: ['-v', 'ON_ERROR_STOP=1'],
    stdinBuffer: sqlBuffer,
  });
}

export async function queryAllTrackedTableCounts(pool: Pool): Promise<Record<string, number>> {
  const entries = await Promise.all(
    BACKUP_TRACKED_TABLES.map(async (tableName) => {
      const res = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM "${tableName}"`,
      );
      return [tableName, Number(res.rows[0]?.count ?? 0)] as const;
    }),
  );
  return Object.fromEntries(entries);
}
