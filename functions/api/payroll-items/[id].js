import { json, round2, badRequest, deleteJournalEntry } from '../../_utils.js';
import { postPayrollJournalEntry } from '../payroll.js';

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const body = await request.json().catch(() => ({}));
    const { allowances = 0, overtime = 0, other_deductions = 0, pcb = 0 } = body;

    const item = await env.DB.prepare(`SELECT * FROM payroll_items WHERE id = ?`).bind(params.id).first();
    if (!item) return json({ error: 'Not found' }, 404);

    const gross = Number(item.basic_salary) + Number(allowances) + Number(overtime);
    const net = round2(
        gross - Number(item.epf_employee) - Number(item.socso_employee) - Number(item.eis_employee)
        - Number(other_deductions) - Number(pcb)
    );

    await env.DB.prepare(
        `UPDATE payroll_items SET allowances=?, overtime=?, other_deductions=?, pcb=?, net_pay=? WHERE id=?`
    ).bind(allowances, overtime, other_deductions, pcb, net, params.id).run();

    const run = await env.DB.prepare(`SELECT run_month FROM payroll_runs WHERE id = ?`).bind(item.payroll_run_id).first();
    await deleteJournalEntry(env, 'payroll_run', item.payroll_run_id);
    try {
        await postPayrollJournalEntry(env, {
            runId: item.payroll_run_id,
            run_month: run.run_month,
            memo: 'Payroll run ' + run.run_month,
        });
    } catch (err) {
        return badRequest('Payroll item updated but ledger posting failed: ' + err.message);
    }

    return json({ ok: true, net_pay: net });
}
