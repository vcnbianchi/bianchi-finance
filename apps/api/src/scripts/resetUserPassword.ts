import 'reflect-metadata';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { buildApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { createDatabaseClient } from '../db/client.js';
import { AdminResetPasswordUseCase, NoopEmailSender } from '../modules/auth/index.js';

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function promptMissing(params: {
  email?: string;
  newPassword?: string;
}): Promise<{ email: string; newPassword: string }> {
  if (params.email && params.newPassword) {
    return { email: params.email, newPassword: params.newPassword };
  }

  const rl = readline.createInterface({ input, output });
  try {
    const email = params.email || (await rl.question('E-mail do usuário: ')).trim();
    const newPassword = params.newPassword || (await rl.question('Nova senha (mínimo 10 caracteres): '));
    return { email, newPassword };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const env = loadEnv();
  const credentials = await promptMissing({
    email: parseArg('--email') ?? process.env.RESET_USER_EMAIL,
    newPassword: parseArg('--password') ?? process.env.RESET_USER_PASSWORD,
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
    const adminReset = app.get(AdminResetPasswordUseCase);
    const result = await adminReset.execute(credentials);
    console.log(
      JSON.stringify(
        {
          status: 'password_reset',
          userId: result.userId,
          email: result.email,
          sessionsRevoked: true,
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
  console.error('Failed to reset user password:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
