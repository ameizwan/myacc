import { json } from '../../../_utils.js';

export async function onRequestGet(context) {
    const { request, env, params } = context;
    const url = new URL(request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');

    const bankAccount = await env.DB.prepare(`
        SELECT ba.*, ca.code, ca.name AS account_name
        FROM bank_accounts ba JOIN chart_of_accounts ca ON ca.id = ba.account_id
        WHERE ba.id = ?
    `).bind(params.id).first();
    if (!bankAccount) return json({ error: 'Not found' }, 404);

    let query = `
        SELECT jl.id, jl.debit, jl.credit, jl.description, jl.reconciled_at,
               je.entry_no, je.entry_date, je.memo, je.source_type
        FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id
        WHERE jl.account_id = ?`;
    const binds = [bankAccount.account_id];
    if (from) { query += ` AND je.entry_date >= ?`; binds.push(from); }
    if (to) { query += ` AND je.entry_date <= ?`; binds.push(to); }
    query += ` ORDER BY je.entry_date, je.id, jl.id`;

    const rows = await env.DB.prepare(query).bind(...binds).all();

    // Opening balance is already represented as a real journal entry (posted when the
    // bank account was created), so the running balance starts at 0, not opening_balance,
    // to avoid double-counting it.
    let running = 0;
    const lines = rows.results.map(l => {
        running += Number(l.debit) - Number(l.credit);
        return { ...l, reconciled: !!l.reconciled_at, running_balance: running };
    });

    return json({
        bank_account: bankAccount,
        opening_balance: bankAccount.opening_balance,
        lines,
        closing_balance: running,
    });
}
