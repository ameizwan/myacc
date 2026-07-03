import { json, badRequest, postJournalEntry, getAccountId, ACCOUNT_CODES } from '../_utils.js';

async function nextBankAccountCode(env) {
    const row = await env.DB.prepare(
        `SELECT code FROM chart_of_accounts WHERE code LIKE '10%' ORDER BY CAST(code AS INTEGER) DESC LIMIT 1`
    ).first();
    const next = row ? parseInt(row.code, 10) + 1 : 1011;
    return String(next);
}

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(`
        SELECT ba.*, ca.code, ca.name AS account_name, ca.active
        FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id = ba.account_id
        ORDER BY ba.id
    `).all();

    const accounts = [];
    for (const ba of rows.results) {
        const sums = await env.DB.prepare(
            `SELECT COALESCE(SUM(debit),0) AS d, COALESCE(SUM(credit),0) AS c FROM journal_lines WHERE account_id = ?`
        ).bind(ba.account_id).first();
        accounts.push({ ...ba, balance: sums.d - sums.c });
    }

    return json(accounts);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { name, account_number = '', bank_name = '', opening_balance = 0 } = body;

    if (!name || !name.trim()) return badRequest('name is required');

    const code = await nextBankAccountCode(env);
    const acctResult = await env.DB.prepare(
        `INSERT INTO chart_of_accounts (code, name, type, normal_balance, is_system, active) VALUES (?, ?, 'asset', 'debit', 0, 1)`
    ).bind(code, name.trim()).run();
    const accountId = acctResult.meta.last_row_id;

    const result = await env.DB.prepare(
        `INSERT INTO bank_accounts (account_id, name, account_number, bank_name, opening_balance) VALUES (?, ?, ?, ?, ?)`
    ).bind(accountId, name.trim(), account_number, bank_name, opening_balance).run();
    const bankAccountId = result.meta.last_row_id;

    const openingAmount = Number(opening_balance) || 0;
    if (openingAmount > 0) {
        const cache = new Map();
        try {
            await postJournalEntry(env, {
                entry_date: new Date().toISOString().slice(0, 10),
                memo: 'Opening balance: ' + name.trim(),
                source_type: 'manual',
                source_id: null,
                lines: [
                    { account_id: accountId, debit: openingAmount, credit: 0 },
                    { account_id: await getAccountId(env, ACCOUNT_CODES.OWNERS_EQUITY, cache), debit: 0, credit: openingAmount },
                ],
            });
        } catch (err) {
            return badRequest('Bank account created but opening balance posting failed: ' + err.message);
        }
    }

    return json({ ok: true, id: bankAccountId, account_id: accountId, code });
}
