import { json, badRequest, hashPassword } from '../_utils.js';

// Protected by env.SETUP_KEY (set this in Cloudflare Pages -> Settings -> Environment Variables).
// Call once with header X-Setup-Key: <your SETUP_KEY value> to create/update the admin login.
// Unlike a plain setup.php file, this is not reachable without the secret, so there is
// no need to delete anything afterward — but you can remove/rotate SETUP_KEY once done if you prefer.

export async function onRequestPost(context) {
    const { request, env } = context;

    const key = request.headers.get('X-Setup-Key');
    if (!env.SETUP_KEY || key !== env.SETUP_KEY) {
        return json({ error: 'Invalid or missing setup key' }, 403);
    }

    const body = await request.json().catch(() => ({}));
    const { name, email, password } = body;

    if (!name || !email || !password || password.length < 8) {
        return badRequest('name, email, and password (min 8 chars) are required');
    }

    const { salt, hash } = await hashPassword(password);

    const existing = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
    if (existing) {
        await env.DB.prepare(`UPDATE users SET name = ?, salt = ?, password_hash = ? WHERE email = ?`)
            .bind(name, salt, hash, email).run();
    } else {
        await env.DB.prepare(`INSERT INTO users (name, email, salt, password_hash) VALUES (?, ?, ?, ?)`)
            .bind(name, email, salt, hash).run();
    }

    return json({ ok: true, message: 'Admin account created/updated.' });
}
