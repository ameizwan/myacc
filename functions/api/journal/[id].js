import { json, badRequest } from '../../_utils.js';

export async function onRequestGet(context) {
    const { env, params } = context;
    const entry = await env.DB.prepare(`SELECT * FROM journal_entries WHERE id = ?`).bind(params.id).first();
    if (!entry) return json({ error: 'Not found' }, 404);

    const lines = await env.DB.prepare(`
        SELECT jl.*, ca.code AS account_code, ca.name AS account_name
        FROM journal_lines jl JOIN chart_of_accounts ca ON ca.id = jl.account_id
        WHERE jl.journal_entry_id = ?
        ORDER BY jl.id
    `).bind(params.id).all();

    return json({ ...entry, lines: lines.results });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    const entry = await env.DB.prepare(`SELECT * FROM journal_entries WHERE id = ?`).bind(params.id).first();
    if (!entry) return json({ error: 'Not found' }, 404);

    if (entry.source_type !== 'manual') {
        return badRequest('Only manual entries can be deleted directly; edit or delete the source record instead');
    }

    await env.DB.prepare(`DELETE FROM journal_entries WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
