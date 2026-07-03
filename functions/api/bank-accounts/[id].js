import { json, badRequest } from '../../_utils.js';

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const body = await request.json().catch(() => ({}));
    const { name, account_number = '', bank_name = '' } = body;

    if (!name || !name.trim()) return badRequest('name is required');

    const ba = await env.DB.prepare(`SELECT * FROM bank_accounts WHERE id = ?`).bind(params.id).first();
    if (!ba) return json({ error: 'Not found' }, 404);

    await env.DB.prepare(`UPDATE bank_accounts SET name = ?, account_number = ?, bank_name = ? WHERE id = ?`)
        .bind(name.trim(), account_number, bank_name, params.id).run();
    await env.DB.prepare(`UPDATE chart_of_accounts SET name = ? WHERE id = ?`)
        .bind(name.trim(), ba.account_id).run();

    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    const ba = await env.DB.prepare(`SELECT * FROM bank_accounts WHERE id = ?`).bind(params.id).first();
    if (!ba) return json({ error: 'Not found' }, 404);

    const account = await env.DB.prepare(`SELECT * FROM chart_of_accounts WHERE id = ?`).bind(ba.account_id).first();
    if (account && account.is_system) {
        return badRequest('This is the default system bank account and cannot be deleted');
    }

    const count = await env.DB.prepare(`SELECT COUNT(*) AS c FROM bank_accounts`).first();
    if (count.c <= 1) {
        return badRequest('At least one bank account is required');
    }

    const usage = await env.DB.prepare(`SELECT COUNT(*) AS c FROM journal_lines WHERE account_id = ?`).bind(ba.account_id).first();
    if (usage.c > 0) {
        return badRequest('Bank account has transaction history and cannot be deleted');
    }

    await env.DB.prepare(`DELETE FROM bank_accounts WHERE id = ?`).bind(params.id).run();
    await env.DB.prepare(`DELETE FROM chart_of_accounts WHERE id = ?`).bind(ba.account_id).run();

    return json({ ok: true });
}
