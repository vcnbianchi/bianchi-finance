import 'reflect-metadata';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { buildApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { createDatabaseClient } from '../db/client.js';
import { BootstrapUserUseCase, NoopEmailSender } from '../modules/auth/index.js';

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function promptMissing(params: {
  name?: string;
  email?: string;
  password?: string;
}): Promise<{ name: string; email: string; password: string }> {
  if (params.name && params.email && params.password) {
    return { name: params.name, email: params.email, password: params.password };
  }

  const rl = readline.createInterface({ input, output });
  try {
    const name = params.name || (await rl.question('Nome completo: ')).trim();
    const email = params.email || (await rl.question('E-mail: ')).trim();
    const password = params.password || (await rl.question('Senha (mínimo 10 caracteres): '));
    return { name, email, password };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const env = loadEnv();
  const credentials = await promptMissing({
    name: parseArg('--name') ?? process.env.BOOTSTRAP_USER_NAME,
    email: parseArg('--email') ?? process.env.BOOTSTRAP_USER_EMAIL,
    password: parseArg('--password') ?? process.env.BOOTSTRAP_USER_PASSWORD,
  });

  const { pool } = createDatabaseClient(env.DATABASE_URL);
  const app = await buildApp({
    pool,
    emailSender: new NoopEmailSender(),
    logLevel: 'silent',
    isProduction: env.NODE_ENV === 'production',
    allowedOrigin: env.WEB_ORIGIN,
    appPublicUrl: env.appPublicUrl,
    registrationEnabled: env.registrationEnabled,
  });

  try {
    const bootstrapUser = app.get(BootstrapUserUseCase);
    const created = await bootstrapUser.execute(credentials);
    console.log(
      JSON.stringify(
        {
          status: 'created',
          user: {
            id: created.id,
            name: created.name,
            email: created.email,
            emailVerified: true,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    await app.close();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Failed to create user:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
