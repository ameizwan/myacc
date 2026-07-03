import { json } from '../../_utils.js';

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const body = await request.json().catch(() => ({}));
    const { status, resign_date } = body;

    if (status === 'resigned') {
        await env.DB.prepare(`UPDATE employees SET status = 'resigned', resign_date = ? WHERE id = ?`)
            .bind(resign_date || new Date().toISOString().slice(0, 10), params.id).run();
    } else if (status) {
        await env.DB.prepare(`UPDATE employees SET status = ? WHERE id = ?`).bind(status, params.id).run();
    }

    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    await env.DB.prepare(`DELETE FROM employees WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
