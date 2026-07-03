import { json, badRequest, recalcBillStatus, postJournalEntry, getAccountId, ACCOUNT_CODES, resolveBankGLAccountId } from '../_utils.js';

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(`
        SELECT bp.*, b.bill_no, s.name AS supplier_name
        FROM bill_payments bp
        JOIN bills b ON b.id = bp.bill_id
        JOIN suppliers s ON s.id = b.supplier_id
        ORDER BY bp.payment_date DESC, bp.id DESC
    `).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { bill_id, amount, payment_date, method = 'bank_transfer', reference = '', notes = '', bank_account_id = null } = body;

    if (!bill_id || !amount || !payment_date) {
        return badRequest('bill_id, amount, and payment_date are required');
    }

    const result = await env.DB.prepare(
        `INSERT INTO bill_payments (bill_id, payment_date, amount, method, reference, notes) VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(bill_id, payment_date, amount, method, reference, notes).run();

    await env.DB.prepare(`UPDATE bills SET amount_paid = amount_paid + ? WHERE id = ?`).bind(amount, bill_id).run();
    await recalcBillStatus(env, bill_id);

    const paymentId = result.meta.last_row_id;
    const cache = new Map();
    try {
        await postJournalEntry(env, {
            entry_date: payment_date,
            memo: 'Payment for bill #' + bill_id,
            source_type: 'bill_payment',
            source_id: paymentId,
            lines: [
                { account_id: await getAccountId(env, ACCOUNT_CODES.AP, cache), debit: amount, credit: 0 },
                { account_id: await resolveBankGLAccountId(env, bank_account_id), debit: 0, credit: amount },
            ],
        });
    } catch (err) {
        return badRequest('Payment saved but ledger posting failed: ' + err.message);
    }

    return json({ ok: true, id: paymentId });
}
