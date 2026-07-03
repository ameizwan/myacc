import { json, badRequest, postJournalEntry } from '../_utils.js';

export async function onRequestGet(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const sourceType = url.searchParams.get('source_type');

    let query = `
        SELECT je.*,
            (SELECT COALESCE(SUM(debit),0) FROM journal_lines WHERE journal_entry_id = je.id) AS total_debit,
            (SELECT COALESCE(SUM(credit),0) FROM journal_lines WHERE journal_entry_id = je.id) AS total_credit
        FROM journal_entries je WHERE 1=1`;
    const binds = [];
    if (from) { query += ` AND je.entry_date >= ?`; binds.push(from); }
    if (to) { query += ` AND je.entry_date <= ?`; binds.push(to); }
    if (sourceType) { query += ` AND je.source_type = ?`; binds.push(sourceType); }
    query += ` ORDER BY je.entry_date DESC, je.id DESC`;

    const rows = await env.DB.prepare(query).bind(...binds).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { entry_date, memo = '', lines = [] } = body;

    if (!entry_date) return badRequest('entry_date is required');
    if (!Array.isArray(lines) || lines.length < 2) return badRequest('At least two lines are required');

    const resolvedLines = [];
    for (const l of lines) {
        const debit = Number(l.debit) || 0;
        const credit = Number(l.credit) || 0;
        if (!debit && !credit) continue;
        if (!l.account_id) return badRequest('Each line requires an account_id');
        const account = await env.DB.prepare(`SELECT id FROM chart_of_accounts WHERE id = ?`).bind(l.account_id).first();
        if (!account) return badRequest('Unknown account_id: ' + l.account_id);
        resolvedLines.push({ account_id: l.account_id, debit, credit, description: l.description || null });
    }
    if (resolvedLines.length < 2) return badRequest('At least two non-zero lines are required');

    try {
        const result = await postJournalEntry(env, {
            entry_date, memo, source_type: 'manual', source_id: null, lines: resolvedLines,
        });
        return json({ ok: true, id: result.id, entry_no: result.entry_no });
    } catch (err) {
        return badRequest(err.message);
    }
}
