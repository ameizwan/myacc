import { json, badRequest, recalcInvoiceStatus, postJournalEntry, getAccountId, ACCOUNT_CODES, resolveBankGLAccountId } from '../_utils.js';

export async function onRequestGet(context) {
    const { env } = context;
    const rows = await env.DB.prepare(`
        SELECT p.*, i.invoice_no, c.name AS customer_name
        FROM payments p
        JOIN invoices i ON i.id = p.invoice_id
        JOIN customers c ON c.id = i.customer_id
        ORDER BY p.payment_date DESC, p.id DESC
    `).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { invoice_id, amount, payment_date, method = 'bank_transfer', reference = '', notes = '', bank_account_id = null } = body;

    if (!invoice_id || !amount || !payment_date) {
        return badRequest('invoice_id, amount, and payment_date are required');
    }

    const result = await env.DB.prepare(
        `INSERT INTO payments (invoice_id, payment_date, amount, method, reference, notes) VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(invoice_id, payment_date, amount, method, reference, notes).run();

    await env.DB.prepare(`UPDATE invoices SET amount_paid = amount_paid + ? WHERE id = ?`).bind(amount, invoice_id).run();
    await recalcInvoiceStatus(env, invoice_id);

    const paymentId = result.meta.last_row_id;
    const cache = new Map();
    try {
        await postJournalEntry(env, {
            entry_date: payment_date,
            memo: 'Payment for invoice #' + invoice_id,
            source_type: 'payment',
            source_id: paymentId,
            lines: [
                { account_id: await resolveBankGLAccountId(env, bank_account_id), debit: amount, credit: 0 },
                { account_id: await getAccountId(env, ACCOUNT_CODES.AR, cache), debit: 0, credit: amount },
            ],
        });
    } catch (err) {
        return badRequest('Payment saved but ledger posting failed: ' + err.message);
    }

    return json({ ok: true, id: paymentId });
}
