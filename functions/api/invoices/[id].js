import { json, badRequest, recalcInvoiceStatus, deleteJournalEntry } from '../../_utils.js';
import { postInvoiceJournalEntry } from '../invoices.js';

export async function onRequestGet(context) {
    const { env, params } = context;
    const id = params.id;

    const invoice = await env.DB.prepare(
        `SELECT i.*, c.name AS customer_name, c.company, c.email, c.phone, c.address
         FROM invoices i JOIN customers c ON c.id = i.customer_id WHERE i.id = ?`
    ).bind(id).first();

    if (!invoice) return json({ error: 'Not found' }, 404);

    const items = await env.DB.prepare(`SELECT * FROM invoice_items WHERE invoice_id = ?`).bind(id).all();

    return json({ ...invoice, items: items.results });
}

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const id = params.id;
    const body = await request.json().catch(() => ({}));
    const { customer_id, invoice_date, due_date = null, tax_percent = 0, notes = '', items = [] } = body;

    if (!customer_id || !invoice_date) return badRequest('customer_id and invoice_date are required');

    let subtotal = 0;
    const lineItems = [];
    for (const it of items) {
        const desc = (it.description || '').trim();
        if (!desc) continue;
        const qty = Number(it.qty) || 0;
        const price = Number(it.unit_price) || 0;
        const lineTotal = qty * price;
        subtotal += lineTotal;
        lineItems.push([desc, qty, price, lineTotal]);
    }
    const taxAmount = subtotal * (Number(tax_percent) / 100);
    const total = subtotal + taxAmount;

    await env.DB.prepare(
        `UPDATE invoices SET customer_id=?, invoice_date=?, due_date=?, subtotal=?, tax_percent=?, tax_amount=?, total=?, notes=? WHERE id=?`
    ).bind(customer_id, invoice_date, due_date, subtotal, tax_percent, taxAmount, total, notes, id).run();

    await env.DB.prepare(`DELETE FROM invoice_items WHERE invoice_id=?`).bind(id).run();
    for (const li of lineItems) {
        await env.DB.prepare(
            `INSERT INTO invoice_items (invoice_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?)`
        ).bind(id, ...li).run();
    }

    await recalcInvoiceStatus(env, id);

    const invRow = await env.DB.prepare(`SELECT invoice_no FROM invoices WHERE id = ?`).bind(id).first();
    await deleteJournalEntry(env, 'invoice', id);
    try {
        await postInvoiceJournalEntry(env, {
            invoiceId: id, invoice_date, subtotal, taxAmount, total,
            memo: 'Invoice ' + (invRow ? invRow.invoice_no : id),
        });
    } catch (err) {
        return badRequest('Invoice updated but ledger posting failed: ' + err.message);
    }

    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    const pays = await env.DB.prepare(`SELECT id FROM payments WHERE invoice_id = ?`).bind(params.id).all();
    for (const p of pays.results) {
        await deleteJournalEntry(env, 'payment', p.id);
    }
    await deleteJournalEntry(env, 'invoice', params.id);
    await env.DB.prepare(`DELETE FROM invoice_items WHERE invoice_id = ?`).bind(params.id).run();
    await env.DB.prepare(`DELETE FROM payments WHERE invoice_id = ?`).bind(params.id).run();
    await env.DB.prepare(`DELETE FROM invoices WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
