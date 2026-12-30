import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../../app.js';
import { RLS_PROTECTED_TABLES, assertRuntimeRoleEnforcesRls, inspectCurrentDatabaseRole } from '../../../db/rlsRole.js';
import { TEST_ORIGIN, createTestDatabasePools, registerTestUser } from '../../../test/testHelpers.js';
import { DrizzleUnitOfWork } from './drizzleUnitOfWork.js';

describe('PostgreSQL Row-Level Security (RLS) — Defense in Depth Integration (Issue #23 / ADR-0017)', () => {
  const { adminPool, appPool, close } = createTestDatabasePools({ appPoolMax: 2 });

  beforeEach(async () => {
    await adminPool.query(
      'TRUNCATE TABLE idempotency_keys, settlements, transaction_shares, expense_adjustments, audit, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, cards, accounts, categories, auth_action_tokens, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await close();
  });

  it('runs API pool with a NOSUPERUSER NOBYPASSRLS role and enforces ENABLE + FORCE RLS on all 14 protected tables', async () => {
    const appRole = await assertRuntimeRoleEnforcesRls(appPool);
    expect(appRole.isSuperuser).toBe(false);
    expect(appRole.canBypassRls).toBe(false);

    const adminRole = await inspectCurrentDatabaseRole(adminPool);
    expect(adminRole.isSuperuser || adminRole.canBypassRls).toBe(true);
    await expect(assertRuntimeRoleEnforcesRls(adminPool)).rejects.toThrow(/bypass Row-Level Security/i);

    const tableFlags = await adminPool.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind = 'r'
         AND c.relname = ANY($1::text[])
       ORDER BY c.relname`,
      [Array.from(RLS_PROTECTED_TABLES)],
    );

    expect(tableFlags.rows).toHaveLength(RLS_PROTECTED_TABLES.length);
    for (const row of tableFlags.rows) {
      expect(row.relrowsecurity, `${row.relname} must have ENABLE ROW LEVEL SECURITY`).toBe(true);
      expect(row.relforcerowsecurity, `${row.relname} must have FORCE ROW LEVEL SECURITY`).toBe(true);
    }

    const policies = await adminPool.query<{ tablename: string; policy_count: string }>(
      `SELECT tablename, COUNT(*)::text AS policy_count
       FROM pg_policies
       WHERE schemaname = 'public'
         AND tablename = ANY($1::text[])
       GROUP BY tablename`,
      [Array.from(RLS_PROTECTED_TABLES)],
    );

    expect(policies.rows).toHaveLength(RLS_PROTECTED_TABLES.length);
    for (const row of policies.rows) {
      expect(Number(row.policy_count)).toBeGreaterThan(0);
    }
  });

  it('blocks unfiltered SELECT/UPDATE/DELETE/INSERT across all 14 protected tables when app.current_user_id is absent or belongs to another user', async () => {
    const app = await buildApp({ pool: appPool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Participant', 'bob@example.com');
    const charlie = await registerTestUser(app, 'Charlie Stranger', 'charlie@example.com');

    // Create private and shared data owned by Alice via API
    const aliceAccountRes = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: alice.mutationHeaders,
      payload: { name: 'Conta Secreta Alice', type: 'checking', initialBalanceCents: 200000 },
    });
    expect(aliceAccountRes.statusCode).toBe(201);
    const aliceAccountId = aliceAccountRes.json().account.id as string;

    const aliceCardRes = await app.inject({
      method: 'POST',
      url: '/cards',
      headers: alice.mutationHeaders,
      payload: { name: 'Cartão Alice', brand: 'visa', closingDay: 10, dueDay: 20 },
    });
    expect(aliceCardRes.statusCode).toBe(201);
    const aliceCardId = aliceCardRes.json().creditCard.id as string;

    // Installment purchase creates installment_purchases + statements + transactions
    const installmentRes = await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: alice.mutationHeaders,
      payload: {
        creditCardId: aliceCardId,
        description: 'Notebook Alice',
        totalAmountCents: 40000,
        totalInstallments: 2,
        purchaseDate: '2026-06-05',
      },
    });
    expect(installmentRes.statusCode).toBe(201);

    // Private expense with idempotency key + private refund adjustment
    const privateTxRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: {
        ...alice.mutationHeaders,
        'idempotency-key': 'rls-test-key-0001',
      },
      payload: {
        type: 'expense',
        description: 'Despesa Privada Alice',
        amountCents: 15000,
        occurredOn: '2026-06-06',
        financialAccountId: aliceAccountId,
      },
    });
    expect(privateTxRes.statusCode).toBe(201);
    const privateTxId = privateTxRes.json().transaction.id as string;

    const privateRefundRes = await app.inject({
      method: 'POST',
      url: `/transactions/${privateTxId}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Estorno privado Alice',
        amountCents: 2000,
        occurredOn: '2026-06-07',
        financialAccountId: aliceAccountId,
      },
    });
    expect(privateRefundRes.statusCode).toBe(201);

    // Shared expense between Alice and Bob + refund + settlement
    const sharedTxRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Jantar Alice e Bob',
        amountCents: 10000,
        occurredOn: '2026-06-08',
        financialAccountId: aliceAccountId,
      },
    });
    expect(sharedTxRes.statusCode).toBe(201);
    const sharedTxId = sharedTxRes.json().transaction.id as string;

    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${sharedTxId}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [
          {
            email: bob.user.email,
            role: 'editor',
            shareAmountCents: 5000,
          },
        ],
      },
    });
    expect(shareRes.statusCode).toBe(201);

    const invitesRes = await app.inject({
      method: 'GET',
      url: '/share-invitations',
      headers: { cookie: bob.cookie },
    });
    expect(invitesRes.statusCode).toBe(200);
    const shareId = invitesRes.json().invitations[0].shareId as string;

    const acceptRes = await app.inject({
      method: 'POST',
      url: `/share-invitations/${shareId}/accept`,
      headers: bob.mutationHeaders,
    });
    expect(acceptRes.statusCode).toBe(200);

    const sharedRefundRes = await app.inject({
      method: 'POST',
      url: `/transactions/${sharedTxId}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Estorno jantar compartilhado',
        amountCents: 1000,
        occurredOn: '2026-06-09',
        financialAccountId: aliceAccountId,
      },
    });
    expect(sharedRefundRes.statusCode).toBe(201);

    const settlementRes = await app.inject({
      method: 'POST',
      url: '/settlements',
      headers: bob.mutationHeaders,
      payload: {
        counterpartyUserId: alice.user.id,
        direction: 'pay',
        amountCents: 2000,
        settledOn: '2026-06-10',
      },
    });
    expect(settlementRes.statusCode).toBe(201);

    // Seed Alice's imported_documents, import_batches, import_batch_items, and private import_batch audit via adminPool
    const docId = randomUUID();
    const batchId = randomUUID();
    const sha = createHash('sha256').update('alice-secret-pdf').digest('hex');
    await adminPool.query(
      `INSERT INTO imported_documents (id, owner_user_id, document_type, original_filename, mime_type, size_bytes, storage_key, sha256_hash)
       VALUES ($1, $2, 'bank_extract', 'extrato-alice.pdf', 'application/pdf', 1024, $3, $4)`,
      [docId, alice.user.id, randomUUID(), sha],
    );
    await adminPool.query(
      `INSERT INTO import_batches (id, owner_user_id, imported_document_id, status)
       VALUES ($1, $2, $3, 'ready_for_review')`,
      [batchId, alice.user.id, docId],
    );
    await adminPool.query(
      `INSERT INTO import_batch_items (import_batch_id, owner_user_id, line_order, type, description, amount_cents, currency_code, occurred_on)
       VALUES ($1, $2, 1, 'expense', 'Item secreto Alice', 9900, 'BRL', '2026-06-08')`,
      [batchId, alice.user.id],
    );
    await adminPool.query(
      `INSERT INTO audit (entity_type, entity_id, transaction_id, actor_user_id, action, changes)
       VALUES ('import_batch', $1, NULL, $2, 'imported_transaction_created', '{}'::jsonb)`,
      [batchId, alice.user.id],
    );

    await app.close();

    // Verify fixture data actually exists in all 14 tables via privileged adminPool
    for (const table of RLS_PROTECTED_TABLES) {
      const countRes = await adminPool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM public."${table}"`,
      );
      expect(Number(countRes.rows[0]?.count ?? 0), `adminPool should see seeded rows in ${table}`).toBeGreaterThan(0);
    }

    // 1. Fail-closed check: NO app.current_user_id set -> 0 rows visible across ALL 14 tables
    for (const table of RLS_PROTECTED_TABLES) {
      const res = await appPool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM public."${table}"`);
      expect(Number(res.rows[0]?.count ?? -1), `unscoped query on ${table} must return 0 rows`).toBe(0);
    }

    // 2. Unfiltered SQL queries simulating forgotten WHERE owner_user_id under Charlie (stranger)
    const charlieClient = await appPool.connect();
    try {
      await charlieClient.query('BEGIN');
      await charlieClient.query(`SELECT set_config('app.current_user_id', $1, true)`, [charlie.user.id]);

      for (const table of RLS_PROTECTED_TABLES) {
        const selectRes = await charlieClient.query<{ id: string }>(`SELECT id FROM public."${table}"`);
        if (table === 'categories') {
          // Charlie only sees Charlie's own seeded default categories, NEVER Alice's or Bob's
          const foreignCats = await charlieClient.query<{ count: string }>(
            `SELECT COUNT(*)::text AS count FROM public.categories WHERE owner_user_id <> $1`,
            [charlie.user.id],
          );
          expect(Number(foreignCats.rows[0]?.count ?? -1)).toBe(0);
        } else {
          expect(selectRes.rows, `Charlie must see 0 rows in ${table} without WHERE`).toHaveLength(0);
        }
      }

      // Unfiltered UPDATE and DELETE by Charlie must affect 0 rows of Alice
      const updAcc = await charlieClient.query(`UPDATE public.accounts SET name = 'Hacked'`);
      expect(updAcc.rowCount).toBe(0);
      const delTx = await charlieClient.query(`DELETE FROM public.transactions`);
      expect(delTx.rowCount).toBe(0);
      const delDocs = await charlieClient.query(`DELETE FROM public.imported_documents`);
      expect(delDocs.rowCount).toBe(0);

      // Forged INSERT attempting to write with owner_user_id = Alice must fail with PostgreSQL 42501 (RLS violation)
      await expect(
        charlieClient.query(
          `INSERT INTO public.accounts (owner_user_id, name, type, bank_code, initial_balance_cents, currency_code)
           VALUES ($1, 'Forged', 'checking', 'other', 0, 'BRL')`,
          [alice.user.id],
        ),
      ).rejects.toMatchObject({ code: '42501' });

      await charlieClient.query('ROLLBACK');
    } finally {
      charlieClient.release();
    }

    // 3. Unfiltered SQL queries under Bob (participant on sharedTxId ONLY)
    const bobClient = await appPool.connect();
    try {
      await bobClient.query('BEGIN');
      await bobClient.query(`SELECT set_config('app.current_user_id', $1, true)`, [bob.user.id]);

      const strictlyPrivateOfAlice = [
        'accounts',
        'cards',
        'statements',
        'installment_purchases',
        'imported_documents',
        'import_batches',
        'import_batch_items',
        'idempotency_keys',
      ] as const;

      for (const table of strictlyPrivateOfAlice) {
        const res = await bobClient.query(`SELECT id FROM public."${table}"`);
        expect(res.rows, `Bob must see 0 private Alice rows in ${table}`).toHaveLength(0);
      }

      // Bob sees ONLY the shared transaction (never Alice's private transactions)
      const bobTxs = await bobClient.query<{ id: string }>(`SELECT id FROM public.transactions`);
      expect(bobTxs.rows.map((r) => r.id)).toEqual([sharedTxId]);

      // Bob sees shares for the shared transaction and the settlement involving Bob
      const bobShares = await bobClient.query<{ transaction_id: string }>(
        `SELECT transaction_id FROM public.transaction_shares`,
      );
      expect(bobShares.rows.length).toBeGreaterThanOrEqual(2);
      expect(bobShares.rows.every((r) => r.transaction_id === sharedTxId)).toBe(true);

      const bobSettlements = await bobClient.query(`SELECT id FROM public.settlements`);
      expect(bobSettlements.rows).toHaveLength(1);

      // Bob sees ONLY audit entries for the shared transaction (never Alice's private import_batch audit)
      const bobAudits = await bobClient.query<{ entity_type: string; transaction_id: string | null }>(
        `SELECT entity_type, transaction_id FROM public.audit`,
      );
      expect(bobAudits.rows.length).toBeGreaterThan(0);
      expect(bobAudits.rows.every((r) => r.transaction_id === sharedTxId)).toBe(true);

      // Bob sees ONLY adjustment on the shared transaction (never Alice's private refund) and cannot write Alice's adjustments
      const bobAdjustments = await bobClient.query<{ original_transaction_id: string }>(
        `SELECT original_transaction_id FROM public.expense_adjustments`,
      );
      expect(bobAdjustments.rows.map((r) => r.original_transaction_id)).toEqual([sharedTxId]);

      const bobUpdAdj = await bobClient.query(`UPDATE public.expense_adjustments SET description = 'Hacked'`);
      expect(bobUpdAdj.rowCount).toBe(0);

      await expect(
        bobClient.query(
          `INSERT INTO public.expense_adjustments (owner_user_id, original_transaction_id, kind, description, amount_cents, currency_code, occurred_on)
           VALUES ($1, $2, 'refund', 'Forged', 100, 'BRL', '2026-06-10')`,
          [alice.user.id, sharedTxId],
        ),
      ).rejects.toMatchObject({ code: '42501' });

      await bobClient.query('ROLLBACK');
    } finally {
      bobClient.release();
    }
  });

  it('prevents app.current_user_id leakage across concurrent requests and DrizzleUnitOfWork operations sharing a 2-connection pg pool', async () => {
    const app = await buildApp({ pool: appPool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Pool', 'alice.pool@example.com');
    const bob = await registerTestUser(app, 'Bob Pool', 'bob.pool@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Exclusiva Alice', type: 'checking', initialBalanceCents: 11100 },
      })
    ).json().account as { id: string; name: string };

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Conta Exclusiva Bob', type: 'checking', initialBalanceCents: 22200 },
      })
    ).json().account as { id: string; name: string };

    const unitOfWork = new DrizzleUnitOfWork(appPool);

    // Fire 60 interleaved concurrent operations over a pool limited to max: 2 connections
    const tasks: Array<Promise<void>> = [];
    for (let i = 0; i < 20; i += 1) {
      tasks.push(
        app.inject({ method: 'GET', url: '/accounts', headers: { cookie: alice.cookie } }).then((res) => {
          expect(res.statusCode).toBe(200);
          const names = (res.json().accounts as Array<{ name: string }>).map((a) => a.name);
          expect(names).toEqual([aliceAcc.name]);
        }),
      );

      tasks.push(
        app.inject({ method: 'GET', url: '/accounts', headers: { cookie: bob.cookie } }).then((res) => {
          expect(res.statusCode).toBe(200);
          const names = (res.json().accounts as Array<{ name: string }>).map((a) => a.name);
          expect(names).toEqual([bobAcc.name]);
        }),
      );

      tasks.push(
        (async () => {
          // Interleave direct unfiltered queries under DrizzleUnitOfWork (Alice, Bob, and unscoped)
          const aliceRows = await unitOfWork.runAsUser(alice.user.id, async () => {
            const res = await unitOfWork.getExecutor().execute<{ id: string }>(sql`SELECT id FROM public.accounts`);
            return res.rows.map((r) => r.id);
          });
          expect(aliceRows).toEqual([aliceAcc.id]);

          const bobRows = await unitOfWork.runAsUser(bob.user.id, async () => {
            const res = await unitOfWork.getExecutor().execute<{ id: string }>(sql`SELECT id FROM public.accounts`);
            return res.rows.map((r) => r.id);
          });
          expect(bobRows).toEqual([bobAcc.id]);

          // Unscoped query immediately reusing one of the 2 pool connections must still be fail-closed (0 rows)
          const unscopedRes = await appPool.query<{ id: string }>(`SELECT id FROM public.accounts`);
          expect(unscopedRes.rows).toHaveLength(0);
        })(),
      );
    }

    await Promise.all(tasks);
    await app.close();
  });
});
