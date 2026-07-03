import { json } from '../../_utils.js';

function currentMonthRange() {
    const now = new Date();
    const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    return { start, end };
}

export async function onRequestGet(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const defaults = currentMonthRange();
    const from = url.searchParams.get('from') || defaults.start;
    const to = url.searchParams.get('to') || defaults.end;

    const rows = await env.DB.prepare(`
        SELECT ca.id, ca.code, ca.name, ca.type, ca.normal_balance,
               COALESCE(SUM(jl.debit), 0) AS total_debit,
               COALESCE(SUM(jl.credit), 0) AS total_credit
        FROM chart_of_accounts ca
        LEFT JOIN (
            SELECT jl.account_id, jl.debit, jl.credit
            FROM journal_lines jl
            JOIN journal_entries je ON je.id = jl.journal_entry_id
            WHERE je.entry_date BETWEEN ? AND ?
        ) jl ON jl.account_id = ca.id
        WHERE ca.type IN ('income', 'expense')
        GROUP BY ca.id
        ORDER BY ca.type, ca.code
    `).bind(from, to).all();

    let incomeTotal = 0, expenseTotal = 0;
    const accounts = rows.results.map(a => {
        const balance = a.normal_balance === 'debit' ? a.total_debit - a.total_credit : a.total_credit - a.total_debit;
        if (a.type === 'income') incomeTotal += balance;
        else expenseTotal += balance;
        return { ...a, balance };
    });

    return json({
        from, to,
        accounts,
        income_total: incomeTotal,
        expense_total: expenseTotal,
        net_profit: incomeTotal - expenseTotal,
    });
}
