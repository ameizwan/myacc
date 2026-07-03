import { json, badRequest, calcStatutory, round2, postJournalEntry, getAccountId, ACCOUNT_CODES } from '../_utils.js';

export async function postPayrollJournalEntry(env, { runId, run_month, memo }) {
    const items = await env.DB.prepare(`SELECT * FROM payroll_items WHERE payroll_run_id = ?`).bind(runId).all();
    if (!items.results.length) return;

    let grossSalaries = 0, epfEmployee = 0, epfEmployer = 0, socsoEmployee = 0, socsoEmployer = 0,
        eisEmployee = 0, eisEmployer = 0, pcbSum = 0, otherDeductionsSum = 0, netPaySum = 0;

    for (const it of items.results) {
        grossSalaries += Number(it.basic_salary) + Number(it.allowances) + Number(it.overtime);
        epfEmployee += Number(it.epf_employee);
        epfEmployer += Number(it.epf_employer);
        socsoEmployee += Number(it.socso_employee);
        socsoEmployer += Number(it.socso_employer);
        eisEmployee += Number(it.eis_employee);
        eisEmployer += Number(it.eis_employer);
        pcbSum += Number(it.pcb);
        otherDeductionsSum += Number(it.other_deductions);
        netPaySum += Number(it.net_pay);
    }

    grossSalaries = round2(grossSalaries);
    epfEmployee = round2(epfEmployee); epfEmployer = round2(epfEmployer);
    socsoEmployee = round2(socsoEmployee); socsoEmployer = round2(socsoEmployer);
    eisEmployee = round2(eisEmployee); eisEmployer = round2(eisEmployer);
    pcbSum = round2(pcbSum); otherDeductionsSum = round2(otherDeductionsSum); netPaySum = round2(netPaySum);

    const cache = new Map();
    const lines = [
        { account_id: await getAccountId(env, ACCOUNT_CODES.SALARIES_EXPENSE, cache), debit: grossSalaries, credit: 0 },
    ];
    if (epfEmployer > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.EPF_EXPENSE, cache), debit: epfEmployer, credit: 0 });
    if (socsoEmployer > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.SOCSO_EXPENSE, cache), debit: socsoEmployer, credit: 0 });
    if (eisEmployer > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.EIS_EXPENSE, cache), debit: eisEmployer, credit: 0 });

    const epfTotal = round2(epfEmployee + epfEmployer);
    const socsoTotal = round2(socsoEmployee + socsoEmployer);
    const eisTotal = round2(eisEmployee + eisEmployer);

    if (epfTotal > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.EPF_PAYABLE, cache), debit: 0, credit: epfTotal });
    if (socsoTotal > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.SOCSO_PAYABLE, cache), debit: 0, credit: socsoTotal });
    if (eisTotal > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.EIS_PAYABLE, cache), debit: 0, credit: eisTotal });
    if (pcbSum > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.PCB_PAYABLE, cache), debit: 0, credit: pcbSum });
    // "Other deductions" (e.g. advance/loan recovery) reduce net pay but aren't owed to a
    // statutory body — park them on Accounts Payable so the entry still balances.
    if (otherDeductionsSum > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.AP, cache), debit: 0, credit: otherDeductionsSum });
    if (netPaySum > 0) lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.NET_SALARIES_PAYABLE, cache), debit: 0, credit: netPaySum });

    await postJournalEntry(env, {
        entry_date: run_month + '-01',
        memo,
        source_type: 'payroll_run',
        source_id: runId,
        lines,
    });
}

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(`SELECT * FROM payroll_runs ORDER BY run_month DESC`).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { run_month } = body;

    if (!run_month) return badRequest('run_month (YYYY-MM) is required');

    const existing = await env.DB.prepare(`SELECT id FROM payroll_runs WHERE run_month = ?`).bind(run_month).first();
    if (existing) {
        return json({ ok: true, id: existing.id, message: 'Run already exists for this month' });
    }

    const result = await env.DB.prepare(`INSERT INTO payroll_runs (run_month) VALUES (?)`).bind(run_month).run();
    const runId = result.meta.last_row_id;

    const employees = await env.DB.prepare(`SELECT * FROM employees WHERE status = 'active'`).all();

    for (const emp of employees.results) {
        const basic = Number(emp.basic_salary) || 0;
        const stat = calcStatutory(basic);
        const net = round2(basic - stat.epf_employee - stat.socso_employee - stat.eis_employee);

        await env.DB.prepare(`
            INSERT INTO payroll_items
            (payroll_run_id, employee_id, basic_salary, allowances, overtime, other_deductions,
             epf_employee, epf_employer, socso_employee, socso_employer, eis_employee, eis_employer, pcb, net_pay)
            VALUES (?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?, ?, 0, ?)
        `).bind(
            runId, emp.id, basic,
            stat.epf_employee, stat.epf_employer,
            stat.socso_employee, stat.socso_employer,
            stat.eis_employee, stat.eis_employer,
            net
        ).run();
    }

    if (employees.results.length) {
        try {
            await postPayrollJournalEntry(env, { runId, run_month, memo: 'Payroll run ' + run_month });
        } catch (err) {
            return badRequest('Payroll run created but ledger posting failed: ' + err.message);
        }
    }

    return json({ ok: true, id: runId });
}
