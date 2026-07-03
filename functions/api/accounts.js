import { json, badRequest } from '../_utils.js';

const TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(`SELECT * FROM chart_of_accounts ORDER BY type, code`).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { code, name, type, normal_balance } = body;

    if (!code || !name) return badRequest('code and name are required');
    if (!TYPES.includes(type)) return badRequest('type must be one of ' + TYPES.join(', '));
    if (!['debit', 'credit'].includes(normal_balance)) return badRequest('normal_balance must be debit or credit');

    const existing = await env.DB.prepare(`SELECT id FROM chart_of_accounts WHERE code = ?`).bind(code).first();
    if (existing) return badRequest('An account with this code already exists');

    const result = await env.DB.prepare(
        `INSERT INTO chart_of_accounts (code, name, type, normal_balance, is_system, active) VALUES (?, ?, ?, ?, 0, 1)`
    ).bind(code, name, type, normal_balance).run();

    return json({ ok: true, id: result.meta.last_row_id });
}
