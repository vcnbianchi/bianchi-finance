import { DEFAULT_CATEGORY_NAMES } from '@bianchi-finance/shared';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { registerTestUser } from '../../test/testHelpers.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('Ledger & Accounts (Financial Accounts, Credit Cards, Statements, Categories)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('seeds private default categories on user registration and rejects unauthenticated requests', async () => {
    const app = await buildApp({ pool, logLevel: 'silent' });

    const unauth = await app.inject({ method: 'GET', url: '/financial-accounts' });
    expect(unauth.statusCode).toBe(401);

    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const catRes = await app.inject({
      method: 'GET',
      url: '/categories',
      headers: { cookie: alice.cookie },
    });

    expect(catRes.statusCode).toBe(200);
    const names = (catRes.json().categories as Array<{ name: string; isDefault: boolean }>).map(
      (c) => c.name,
    );
    expect(names.length).toBe(DEFAULT_CATEGORY_NAMES.length);
    for (const defName of DEFAULT_CATEGORY_NAMES) {
      expect(names).toContain(defName);
    }

    await app.close();
  });

  it('supports Financial Account CRUD, archiving, CSRF enforcement, and strict 404 isolation (SEC-02, SEC-03)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: 'http://localhost:5173' });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    // Missing CSRF token fails with 403
    const noCsrf = await app.inject({
      method: 'POST',
      url: '/financial-accounts',
      headers: { cookie: alice.cookie },
      payload: { name: 'Nubank', type: 'checking', initialBalanceCents: 150000 },
    });
    expect(noCsrf.statusCode).toBe(403);

    // Create
    const createRes = await app.inject({
      method: 'POST',
      url: '/financial-accounts',
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
      payload: {
        name: 'Conta Principal',
        type: 'checking',
        bankCode: 'itau',
        branchNumber: '1234',
        accountNumber: '56789',
        accountDigit: '0',
        initialBalanceCents: 123456,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const accountId = createRes.json().account.id as string;
    expect(createRes.json().account.initialBalanceCents).toBe(123456);
    expect(createRes.json().account.currencyCode).toBe('BRL');
    expect(createRes.json().account.bankCode).toBe('itau');
    expect(createRes.json().account.branchNumber).toBe('1234');
    expect(createRes.json().account.accountNumber).toBe('56789');
    expect(createRes.json().account.accountDigit).toBe('0');

    // Update
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/financial-accounts/${accountId}`,
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
      payload: {
        name: 'Conta Corrente Itaú',
        bankCode: 'nubank',
        branchNumber: '0001',
        accountNumber: '998877',
        accountDigit: '1',
        initialBalanceCents: 200000,
      },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().account.name).toBe('Conta Corrente Itaú');
    expect(patchRes.json().account.bankCode).toBe('nubank');
    expect(patchRes.json().account.branchNumber).toBe('0001');
    expect(patchRes.json().account.accountNumber).toBe('998877');
    expect(patchRes.json().account.accountDigit).toBe('1');

    // Archive & Unarchive
    const archiveRes = await app.inject({
      method: 'POST',
      url: `/financial-accounts/${accountId}/archive`,
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
    });
    expect(archiveRes.statusCode).toBe(200);
    expect(archiveRes.json().account.archivedAt).toBeTruthy();

    // Isolation: Bob cannot see, edit, or archive Alice's account (returns 404)
    const bobList = await app.inject({
      method: 'GET',
      url: '/financial-accounts',
      headers: { cookie: bob.cookie },
    });
    expect(bobList.json().accounts).toHaveLength(0);

    const bobPatch = await app.inject({
      method: 'PATCH',
      url: `/financial-accounts/${accountId}`,
      headers: {
        cookie: bob.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': bob.csrfToken,
      },
      payload: { name: 'Hacked' },
    });
    expect(bobPatch.statusCode).toBe(404);

    const bobArchive = await app.inject({
      method: 'POST',
      url: `/financial-accounts/${accountId}/archive`,
      headers: {
        cookie: bob.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': bob.csrfToken,
      },
    });
    expect(bobArchive.statusCode).toBe(404);

    await app.close();
  });

  it('supports Credit Card CRUD, generates initial Statement, and isolates cards/statements between users', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: 'http://localhost:5173' });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const invalidCard = await app.inject({
      method: 'POST',
      url: '/credit-cards',
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
      payload: { name: 'Cartão Inválido', closingDay: 32, dueDay: 10 },
    });
    expect(invalidCard.statusCode).toBe(400);

    const createCard = await app.inject({
      method: 'POST',
      url: '/credit-cards',
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
      payload: { name: 'Visa Infinite', brand: 'visa', closingDay: 25, dueDay: 5 },
    });
    expect(createCard.statusCode).toBe(201);
    expect(createCard.json().creditCard.brand).toBe('visa');
    const cardId = createCard.json().creditCard.id as string;

    const stmtRes = await app.inject({
      method: 'GET',
      url: `/credit-cards/${cardId}/statements`,
      headers: { cookie: alice.cookie },
    });
    expect(stmtRes.statusCode).toBe(200);
    expect(stmtRes.json().statements).toHaveLength(1);
    expect(stmtRes.json().statements[0].status).toBe('open');

    // Bob receives 404 on Alice's card and statements
    const bobStmt = await app.inject({
      method: 'GET',
      url: `/credit-cards/${cardId}/statements`,
      headers: { cookie: bob.cookie },
    });
    expect(bobStmt.statusCode).toBe(404);

    await app.close();
  });

  it('supports Category CRUD, partial unique active name constraint, safe deletion, and 404 isolation', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: 'http://localhost:5173' });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    // Duplicate active category fails with 409
    const dupCat = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
      payload: { name: ' alimentação ' },
    });
    expect(dupCat.statusCode).toBe(409);

    // Create custom category
    const createCat = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
      payload: { name: 'Assinaturas' },
    });
    expect(createCat.statusCode).toBe(201);
    const catId = createCat.json().category.id as string;

    // Rename
    const renameCat = await app.inject({
      method: 'PATCH',
      url: `/categories/${catId}`,
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
      payload: { name: 'Streaming' },
    });
    expect(renameCat.statusCode).toBe(200);
    expect(renameCat.json().category.name).toBe('Streaming');

    // Bob cannot delete Alice's category
    const bobDel = await app.inject({
      method: 'DELETE',
      url: `/categories/${catId}`,
      headers: {
        cookie: bob.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': bob.csrfToken,
      },
    });
    expect(bobDel.statusCode).toBe(404);

    // Alice cannot pass Bob's category as replacementCategoryId
    const bobCats = await app.inject({
      method: 'GET',
      url: '/categories',
      headers: { cookie: bob.cookie },
    });
    const bobCatId = bobCats.json().categories[0].id as string;

    const badReplace = await app.inject({
      method: 'DELETE',
      url: `/categories/${catId}?replacementCategoryId=${bobCatId}`,
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
    });
    expect(badReplace.statusCode).toBe(404);

    // Bob cannot PATCH, archive, or unarchive Alice's category or credit card (SEC-03 full mutation coverage)
    const aliceCardRes = await app.inject({
      method: 'POST',
      url: '/credit-cards',
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
      payload: { name: 'Cartão Privado Alice', brand: 'visa', closingDay: 10, dueDay: 20 },
    });
    expect(aliceCardRes.statusCode).toBe(201);
    const aliceCardId = aliceCardRes.json().creditCard.id as string;

    const bobHeaders = {
      cookie: bob.cookie,
      origin: 'http://localhost:5173',
      'x-csrf-token': bob.csrfToken,
    };

    const crossUserMutChecks = await Promise.all([
      app.inject({
        method: 'PATCH',
        url: `/credit-cards/${aliceCardId}`,
        headers: bobHeaders,
        payload: { name: 'Hacked Card' },
      }),
      app.inject({
        method: 'POST',
        url: `/credit-cards/${aliceCardId}/archive`,
        headers: bobHeaders,
      }),
      app.inject({
        method: 'POST',
        url: `/credit-cards/${aliceCardId}/unarchive`,
        headers: bobHeaders,
      }),
      app.inject({
        method: 'PATCH',
        url: `/categories/${catId}`,
        headers: bobHeaders,
        payload: { name: 'Hacked Category' },
      }),
      app.inject({
        method: 'POST',
        url: `/categories/${catId}/archive`,
        headers: bobHeaders,
      }),
      app.inject({
        method: 'POST',
        url: `/categories/${catId}/unarchive`,
        headers: bobHeaders,
      }),
    ]);

    for (const res of crossUserMutChecks) {
      expect(res.statusCode).toBe(404);
    }

    // Alice deletes her category cleanly
    const delOk = await app.inject({
      method: 'DELETE',
      url: `/categories/${catId}`,
      headers: {
        cookie: alice.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': alice.csrfToken,
      },
    });
    expect(delOk.statusCode).toBe(204);

    await app.close();
  });

  it('enforces PostgreSQL core CHECK constraints on financial_accounts and credit_cards', async () => {
    const app = await buildApp({ pool, logLevel: 'silent' });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    await app.close();

    await expect(
      pool.query(
        `INSERT INTO credit_cards (owner_user_id, name, closing_day, due_day) VALUES ($1, 'Card', 0, 10)`,
        [alice.user.id],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO financial_accounts (owner_user_id, name, type, currency_code) VALUES ($1, 'Conta USD', 'checking', 'USD')`,
        [alice.user.id],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO financial_accounts (owner_user_id, name, type, bank_code) VALUES ($1, 'Banco Inválido', 'checking', 'invalid_bank')`,
        [alice.user.id],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO credit_cards (owner_user_id, name, brand, closing_day, due_day) VALUES ($1, 'Card', 'invalid_brand', 10, 20)`,
        [alice.user.id],
      ),
    ).rejects.toThrow();
  });
});
