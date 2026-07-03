import { json, badRequest, hashPassword } from '../_utils.js';

const ROLES = ['admin', 'staff', 'viewer'];

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(
        `SELECT id, name, email, role, active, created_at FROM users ORDER BY name`
    ).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { name, email, password, role } = body;

    if (!name || !email || !password || password.length < 8) {
        return badRequest('name, email, and password (min 8 chars) are required');
    }
    if (!ROLES.includes(role)) {
        return badRequest('role must be one of ' + ROLES.join(', '));
    }

    const existing = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
    if (existing) return badRequest('A user with this email already exists');

    const { salt, hash } = await hashPassword(password);
    const result = await env.DB.prepare(
        `INSERT INTO users (name, email, salt, password_hash, role, active) VALUES (?, ?, ?, ?, ?, 1)`
    ).bind(name, email, salt, hash, role).run();

    return json({ ok: true, id: result.meta.last_row_id });
}
