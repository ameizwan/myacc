import { json } from '../../_utils.js';

export async function onRequestGet(context) {
    const { request, env } = context;
    const asOf = new URL(request.url).searchParams.get('as_of') || new Date().toISOString().slice(0, 10);

    const rows = await env.DB.prepare(`
        SELECT ca.id, ca.code, ca.name, ca.type, ca.normal_balance,
               COALESCE(SUM(jl.debit), 0) AS total_debit,
               COALESCE(SUM(jl.credit), 0) AS total_credit
        FROM chart_of_accounts ca
        LEFT JOIN (
            SELECT jl.account_id, jl.debit, jl.credit
            FROM journal_lines jl
            JOIN journal_entries je ON je.id = jl.journal_entry_id
            WHERE je.entry_date <= ?
        ) jl ON jl.account_id = ca.id
        GROUP BY ca.id
        ORDER BY ca.type, ca.code
    `).bind(asOf).all();

    let totalDebitSum = 0, totalCreditSum = 0;
    const accounts = rows.results.map(a => {
        const balance = a.normal_balance === 'debit' ? a.total_debit - a.total_credit : a.total_credit - a.total_debit;
        totalDebitSum += a.total_debit;
        totalCreditSum += a.total_credit;
        return { ...a, balance };
    });

    return json({
        as_of: asOf,
        accounts,
        total_debit_sum: totalDebitSum,
        total_credit_sum: totalCreditSum,
    });
}
