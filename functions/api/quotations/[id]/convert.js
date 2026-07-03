import { json, nextDocNo, badRequest } from '../../../_utils.js';
import { postInvoiceJournalEntry } from '../../invoices.js';

export async function onRequestPost(context) {
    const { env, params } = context;
    const id = params.id;

    const q = await env.DB.prepare(`SELECT * FROM quotations WHERE id = ?`).bind(id).first();
    if (!q) return json({ error: 'Quotation not found' }, 404);

    const invoiceNo = await nextDocNo(env, 'invoices', 'invoice_no', 'INV');
    const today = new Date().toISOString().slice(0, 10);
    const dueDate = new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10);

    const result = await env.DB.prepare(
        `INSERT INTO invoices (invoice_no, customer_id, quotation_id, invoice_date, due_date, subtotal, tax_percent, tax_amount, total, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(invoiceNo, q.customer_id, q.id, today, dueDate, q.subtotal, q.tax_percent, q.tax_amount, q.total, q.notes).run();

    const invoiceId = result.meta.last_row_id;

    const items = await env.DB.prepare(`SELECT * FROM quotation_items WHERE quotation_id = ?`).bind(id).all();
    for (const it of items.results) {
        await env.DB.prepare(
            `INSERT INTO invoice_items (invoice_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?)`
        ).bind(invoiceId, it.description, it.qty, it.unit_price, it.line_total).run();
    }

    await env.DB.prepare(`UPDATE quotations SET status = 'converted' WHERE id = ?`).bind(id).run();

    try {
        await postInvoiceJournalEntry(env, {
            invoiceId, invoice_date: today, subtotal: q.subtotal, taxAmount: q.tax_amount, total: q.total,
            memo: 'Invoice ' + invoiceNo + ' (from quotation ' + q.quote_no + ')',
        });
    } catch (err) {
        return badRequest('Invoice created but ledger posting failed: ' + err.message);
    }

    return json({ ok: true, invoice_id: invoiceId, invoice_no: invoiceNo });
}
