import { parseCookies, clearCookieHeader } from '../_utils.js';

export async function onRequestPost(context) {
    const { request, env } = context;
    const cookies = parseCookies(request);
    const token = cookies['session'];

    if (token) {
        await env.DB.prepare(`DELETE FROM sessions WHERE token = ?`).bind(token).run();
    }

    return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': clearCookieHeader(),
        },
    });
}
