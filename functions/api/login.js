import { json, badRequest, verifyPassword, generateToken, sessionCookieHeader } from '../_utils.js';

const SESSION_DAYS = 7;

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { email, password } = body;

    if (!email || !password) {
        return badRequest('email and password are required');
    }

    const user = await env.DB.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first();
    if (!user) {
        return json({ error: 'Invalid email or password' }, 401);
    }

    const valid = await verifyPassword(password, user.salt, user.password_hash);
    if (!valid) {
        return json({ error: 'Invalid email or password' }, 401);
    }
    if (!user.active) {
        return json({ error: 'This account has been deactivated' }, 401);
    }

    const token = generateToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString();
    await env.DB.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)`)
        .bind(token, user.id, expiresAt).run();

    return new Response(JSON.stringify({ ok: true, name: user.name, email: user.email, role: user.role }), {
        status: 200,
        headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': sessionCookieHeader(token, SESSION_DAYS * 86400),
        },
    });
}
