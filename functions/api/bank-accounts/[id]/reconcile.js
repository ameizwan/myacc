import { json, badRequest, round2 } from '../../../_utils.js';

export async function onRequestPost(context) {
    const { request, env, params } = context;
    const body = await request.json().catch(() => ({}));
    const { statement_lines = [] } = body;

    const bankAccount = await env.DB.prepare(`SELECT * FROM bank_accounts WHERE id = ?`).bind(params.id).first();
    if (!bankAccount) return json({ error: 'Not found' }, 404);
    if (!Array.isArray(statement_lines) || !statement_lines.length) {
        return badRequest('statement_lines is required');
    }

    const matched = [];
    const unmatched_statement_lines = [];

    for (const line of statement_lines) {
        const date = line.date;
        const amount = round2(Number(line.amount) || 0);
        if (!date || !amount) { unmatched_statement_lines.push(line); continue; }

        const side = amount > 0 ? 'debit' : 'credit';
        const absAmount = Math.abs(amount);

        const candidates = await env.DB.prepare(`
            SELECT jl.id FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id
            WHERE jl.account_id = ? AND jl.reconciled_at IS NULL AND je.entry_date = ? AND jl.${side} = ?
        `).bind(bankAccount.account_id, date, absAmount).all();

        if (candidates.results.length === 1) {
            const lineId = candidates.results[0].id;
            await env.DB.prepare(`UPDATE journal_lines SET reconciled_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(lineId).run();
            matched.push({ statement_line: line, journal_line_id: lineId });
        } else {
            unmatched_statement_lines.push(line);
        }
    }

    const stillUnreconciled = await env.DB.prepare(`
        SELECT jl.id, jl.debit, jl.credit, jl.description, je.entry_no, je.entry_date, je.memo
        FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id
        WHERE jl.account_id = ? AND jl.reconciled_at IS NULL
        ORDER BY je.entry_date, je.id
    `).bind(bankAccount.account_id).all();

    return json({
        matched,
        unmatched_statement_lines,
        still_unreconciled: stillUnreconciled.results,
    });
}
