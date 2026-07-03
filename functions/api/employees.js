import { json, badRequest, nextDocNo } from '../_utils.js';

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(`SELECT * FROM employees ORDER BY status ASC, name ASC`).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const {
        employee_no, name, ic_no = '', position = '', department = '',
        email = '', phone = '', join_date = null, basic_salary,
        bank_name = '', bank_account = ''
    } = body;

    if (!name || basic_salary === undefined) return badRequest('name and basic_salary are required');

    const empNo = employee_no || await nextDocNo(env, 'employees', 'employee_no', 'EMP');

    const result = await env.DB.prepare(
        `INSERT INTO employees (employee_no, name, ic_no, position, department, email, phone, join_date, basic_salary, bank_name, bank_account)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(empNo, name, ic_no, position, department, email, phone, join_date, basic_salary, bank_name, bank_account).run();

    return json({ ok: true, id: result.meta.last_row_id, employee_no: empNo });
}
