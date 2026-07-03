import { json, badRequest } from '../_utils.js';

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(`SELECT * FROM suppliers ORDER BY name ASC`).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { name, company = '', email = '', phone = '', address = '' } = body;

    if (!name) return badRequest('name is required');

    const result = await env.DB.prepare(
        `INSERT INTO suppliers (name, company, email, phone, address) VALUES (?, ?, ?, ?, ?)`
    ).bind(name, company, email, phone, address).run();

    return json({ ok: true, id: result.meta.last_row_id });
}

export async function onRequestDelete(context) {
    const { request, env } = context;
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return badRequest('id is required');

    await env.DB.prepare(`DELETE FROM suppliers WHERE id = ?`).bind(id).run();
    return json({ ok: true });
}
