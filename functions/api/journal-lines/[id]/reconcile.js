import { json } from '../../../_utils.js';

export async function onRequestPost(context) {
    const { env, params } = context;
    const line = await env.DB.prepare(`SELECT * FROM journal_lines WHERE id = ?`).bind(params.id).first();
    if (!line) return json({ error: 'Not found' }, 404);

    if (line.reconciled_at) {
        await env.DB.prepare(`UPDATE journal_lines SET reconciled_at = NULL WHERE id = ?`).bind(params.id).run();
        return json({ ok: true, reconciled: false });
    } else {
        await env.DB.prepare(`UPDATE journal_lines SET reconciled_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(params.id).run();
        return json({ ok: true, reconciled: true });
    }
}
