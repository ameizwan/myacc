import { json, badRequest } from '../_utils.js';

export async function onRequestGet(context) {
    const { request, env } = context;
    const status = new URL(request.url).searchParams.get('status');

    let query = `
        SELECT l.*, e.name AS employee_name, e.employee_no
        FROM leave_requests l JOIN employees e ON e.id = l.employee_id
    `;
    const binds = [];
    if (status) {
        query += ` WHERE l.status = ?`;
        binds.push(status);
    }
    query += ` ORDER BY l.start_date DESC, l.id DESC`;

    const rows = await env.DB.prepare(query).bind(...binds).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { employee_id, leave_type = 'annual', start_date, end_date, reason = '' } = body;

    if (!employee_id || !start_date || !end_date) {
        return badRequest('employee_id, start_date, and end_date are required');
    }

    const days = Math.max((new Date(end_date) - new Date(start_date)) / 86400000 + 1, 0.5);

    const result = await env.DB.prepare(
        `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days, reason) VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(employee_id, leave_type, start_date, end_date, days, reason).run();

    return json({ ok: true, id: result.meta.last_row_id });
}
