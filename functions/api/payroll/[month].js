import { json } from '../../_utils.js';

export async function onRequestGet(context) {
    const { env, params } = context;
    const month = params.month;

    const run = await env.DB.prepare(`SELECT * FROM payroll_runs WHERE run_month = ?`).bind(month).first();
    if (!run) return json({ run: null, items: [] });

    const items = await env.DB.prepare(`
        SELECT pi.*, e.name AS employee_name, e.employee_no, e.position
        FROM payroll_items pi JOIN employees e ON e.id = pi.employee_id
        WHERE pi.payroll_run_id = ?
        ORDER BY e.name
    `).bind(run.id).all();

    return json({ run, items: items.results });
}
