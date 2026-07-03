import { json } from '../../_utils.js';

export async function onRequestGet(context) {
    const { request, env } = context;
    const asOf = new URL(request.url).searchParams.get('as_of') || new Date().toISOString().slice(0, 10);

    const bsRows = await env.DB.prepare(`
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
        WHERE ca.type IN ('asset', 'liability', 'equity')
        GROUP BY ca.id
        ORDER BY ca.type, ca.code
    `).bind(asOf).all();

    const plRows = await env.DB.prepare(`
        SELECT ca.type, ca.normal_balance,
               COALESCE(SUM(jl.debit), 0) AS total_debit,
               COALESCE(SUM(jl.credit), 0) AS total_credit
        FROM chart_of_accounts ca
        LEFT JOIN (
            SELECT jl.account_id, jl.debit, jl.credit
            FROM journal_lines jl
            JOIN journal_entries je ON je.id = jl.journal_entry_id
            WHERE je.entry_date <= ?
        ) jl ON jl.account_id = ca.id
        WHERE ca.type IN ('income', 'expense')
        GROUP BY ca.id
    `).bind(asOf).all();

    let netProfitToDate = 0;
    for (const r of plRows.results) {
        const balance = r.normal_balance === 'debit' ? r.total_debit - r.total_credit : r.total_credit - r.total_debit;
        netProfitToDate += r.type === 'income' ? balance : -balance;
    }

    const assets = [], liabilities = [], equity = [];
    let totalAssets = 0, totalLiabilities = 0, totalEquity = 0;
    for (const a of bsRows.results) {
        const balance = a.normal_balance === 'debit' ? a.total_debit - a.total_credit : a.total_credit - a.total_debit;
        const row = { ...a, balance };
        if (a.type === 'asset') { assets.push(row); totalAssets += balance; }
        else if (a.type === 'liability') { liabilities.push(row); totalLiabilities += balance; }
        else { equity.push(row); totalEquity += balance; }
    }

    totalEquity += netProfitToDate;

    return json({
        as_of: asOf,
        assets, liabilities, equity,
        retained_earnings_current: netProfitToDate,
        total_assets: totalAssets,
        total_liabilities: totalLiabilities,
        total_equity: totalEquity,
        total_liabilities_equity: totalLiabilities + totalEquity,
    });
}
