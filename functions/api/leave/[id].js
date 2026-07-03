import { json, badRequest } from '../../_utils.js';

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const body = await request.json().catch(() => ({}));
    const { status } = body;

    if (!['pending', 'approved', 'rejected'].includes(status)) {
        return badRequest('status must be pending, approved, or rejected');
    }

    await env.DB.prepare(`UPDATE leave_requests SET status = ? WHERE id = ?`).bind(status, params.id).run();
    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    await env.DB.prepare(`DELETE FROM leave_requests WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
