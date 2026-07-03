import { json, badRequest, postJournalEntry, getAccountId, ACCOUNT_CODES, resolveBankGLAccountId } from '../_utils.js';

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(`
        SELECT e.*, cat.name AS category_name
        FROM expenses e LEFT JOIN categories cat ON cat.id = e.category_id
        ORDER BY e.expense_date DESC, e.id DESC
    `).all();
    const categories = await env.DB.prepare(`SELECT * FROM categories WHERE type = 'expense' ORDER BY name`).all();
    return json({ expenses: rows.results, categories: categories.results });
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { category_id = null, expense_date, description = '', amount, bank_account_id = null } = body;

    if (!expense_date || amount === undefined) return badRequest('expense_date and amount are required');

    const result = await env.DB.prepare(
        `INSERT INTO expenses (category_id, expense_date, description, amount) VALUES (?, ?, ?, ?)`
    ).bind(category_id, expense_date, description, amount).run();

    const expenseId = result.meta.last_row_id;

    const cache = new Map();
    let expenseAccountId = null;
    if (category_id) {
        const cat = await env.DB.prepare(`SELECT account_id FROM categories WHERE id = ?`).bind(category_id).first();
        if (cat && cat.account_id) expenseAccountId = cat.account_id;
    }
    if (!expenseAccountId) expenseAccountId = await getAccountId(env, ACCOUNT_CODES.MISC_EXPENSE, cache);
    const bankAccountId = await resolveBankGLAccountId(env, bank_account_id);

    try {
        await postJournalEntry(env, {
            entry_date: expense_date,
            memo: description || 'Expense',
            source_type: 'expense',
            source_id: expenseId,
            lines: [
                { account_id: expenseAccountId, debit: amount, credit: 0 },
                { account_id: bankAccountId, debit: 0, credit: amount },
            ],
        });
    } catch (err) {
        return badRequest('Expense saved but ledger posting failed: ' + err.message);
    }

    return json({ ok: true, id: expenseId });
}
