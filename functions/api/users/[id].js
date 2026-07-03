import { json, badRequest, hashPassword } from '../../_utils.js';

const ROLES = ['admin', 'staff', 'viewer'];

async function countOtherActiveAdmins(env, excludeId) {
    const row = await env.DB.prepare(
        `SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND active = 1 AND id != ?`
    ).bind(excludeId).first();
    return row.c;
}

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const currentUser = context.data.user;
    const body = await request.json().catch(() => ({}));
    const { name, email, role, active, password } = body;

    const target = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(params.id).first();
    if (!target) return json({ error: 'Not found' }, 404);

    if (!name || !email) return badRequest('name and email are required');
    if (!ROLES.includes(role)) return badRequest('role must be one of ' + ROLES.join(', '));

    const isSelf = String(currentUser.id) === String(params.id);
    const becomingInactive = !active;
    const losingAdmin = target.role === 'admin' && (role !== 'admin' || becomingInactive);

    if (isSelf && (becomingInactive || losingAdmin)) {
        return badRequest('You cannot deactivate or demote your own account');
    }
    if (losingAdmin) {
        const otherAdmins = await countOtherActiveAdmins(env, params.id);
        if (otherAdmins === 0) {
            return badRequest('At least one active admin is required');
        }
    }

    await env.DB.prepare(`UPDATE users SET name = ?, email = ?, role = ?, active = ? WHERE id = ?`)
        .bind(name, email, role, active ? 1 : 0, params.id).run();

    if (password) {
        if (password.length < 8) return badRequest('password must be at least 8 characters');
        const { salt, hash } = await hashPassword(password);
        await env.DB.prepare(`UPDATE users SET salt = ?, password_hash = ? WHERE id = ?`)
            .bind(salt, hash, params.id).run();
    }

    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    const currentUser = context.data.user;

    const target = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(params.id).first();
    if (!target) return json({ error: 'Not found' }, 404);

    if (String(currentUser.id) === String(params.id)) {
        return badRequest('You cannot delete your own account');
    }
    if (target.role === 'admin' && target.active) {
        const otherAdmins = await countOtherActiveAdmins(env, params.id);
        if (otherAdmins === 0) {
            return badRequest('At least one active admin is required');
        }
    }

    await env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(params.id).run();
    await env.DB.prepare(`DELETE FROM users WHERE id = ?`).bind(params.id).run();

    return json({ ok: true });
}
