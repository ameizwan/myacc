import { json, badRequest } from '../_utils.js';

export async function onRequestGet(context) {
    const { env } = context;
    let row = await env.DB.prepare(`SELECT company_name, logo_data_url FROM settings WHERE id = 1`).first();
    if (!row) {
        await env.DB.prepare(`INSERT OR IGNORE INTO settings (id, company_name) VALUES (1, 'My Accounting')`).run();
        row = { company_name: 'My Accounting', logo_data_url: null };
    }
    return json(row);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { company_name, logo_data_url } = body;

    if (!company_name || !company_name.trim()) {
        return badRequest('company_name is required');
    }

    // Basic guard: keep logo payload reasonable (D1 row size limits + fast page loads)
    if (logo_data_url && logo_data_url.length > 900000) {
        return badRequest('Logo image is too large. Please use a smaller file (under ~650KB).');
    }

    await env.DB.prepare(
        `INSERT INTO settings (id, company_name, logo_data_url, updated_at)
         VALUES (1, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(id) DO UPDATE SET company_name = excluded.company_name, logo_data_url = excluded.logo_data_url, updated_at = CURRENT_TIMESTAMP`
    ).bind(company_name.trim(), logo_data_url || null).run();

    return json({ ok: true });
}
