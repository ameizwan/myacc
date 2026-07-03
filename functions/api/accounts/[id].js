import { json, badRequest } from '../../_utils.js';

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const body = await request.json().catch(() => ({}));
    const { name, active = 1 } = body;

    if (!name || !name.trim()) return badRequest('name is required');

    await env.DB.prepare(`UPDATE chart_of_accounts SET name = ?, active = ? WHERE id = ?`)
        .bind(name.trim(), active ? 1 : 0, params.id).run();

    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    const account = await env.DB.prepare(`SELECT * FROM chart_of_accounts WHERE id = ?`).bind(params.id).first();
    if (!account) return json({ error: 'Not found' }, 404);

    if (account.is_system) {
        return badRequest('System accounts cannot be deleted — deactivate instead');
    }

    const usage = await env.DB.prepare(`SELECT COUNT(*) as c FROM journal_lines WHERE account_id = ?`).bind(params.id).first();
    if (usage.c > 0) {
        return badRequest('Account has journal history and cannot be deleted — deactivate instead');
    }

    await env.DB.prepare(`DELETE FROM chart_of_accounts WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
