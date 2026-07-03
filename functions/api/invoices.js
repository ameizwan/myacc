import { json, badRequest, nextDocNo, recalcInvoiceStatus, postJournalEntry, getAccountId, ACCOUNT_CODES } from '../_utils.js';

export async function postInvoiceJournalEntry(env, { invoiceId, invoice_date, subtotal, taxAmount, total, memo }) {
    const cache = new Map();
    const lines = [
        { account_id: await getAccountId(env, ACCOUNT_CODES.AR, cache), debit: total, credit: 0 },
        { account_id: await getAccountId(env, ACCOUNT_CODES.SERVICE_REVENUE, cache), debit: 0, credit: subtotal },
    ];
    if (taxAmount > 0) {
        lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.TAX_PAYABLE, cache), debit: 0, credit: taxAmount });
    }
    await postJournalEntry(env, {
        entry_date: invoice_date,
        memo,
        source_type: 'invoice',
        source_id: invoiceId,
        lines,
    });
}

export async function onRequestGet(context) {
    const { request, env } = context;
    const status = new URL(request.url).searchParams.get('status');

    let query = `SELECT i.*, c.name AS customer_name FROM invoices i JOIN customers c ON c.id = i.customer_id`;
    const binds = [];
    if (status) {
        query += ` WHERE i.status = ?`;
        binds.push(status);
    }
    query += ` ORDER BY i.invoice_date DESC, i.id DESC`;

    const rows = await env.DB.prepare(query).bind(...binds).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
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

    const invoiceNo = await nextDocNo(env, 'invoices', 'invoice_no', 'INV');

    const result = await env.DB.prepare(
        `INSERT INTO invoices (invoice_no, customer_id, invoice_date, due_date, subtotal, tax_percent, tax_amount, total, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(invoiceNo, customer_id, invoice_date, due_date, subtotal, tax_percent, taxAmount, total, notes).run();

    const invoiceId = result.meta.last_row_id;

    for (const li of lineItems) {
        await env.DB.prepare(
            `INSERT INTO invoice_items (invoice_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?)`
        ).bind(invoiceId, ...li).run();
    }

    await recalcInvoiceStatus(env, invoiceId);

    try {
        await postInvoiceJournalEntry(env, {
            invoiceId, invoice_date, subtotal, taxAmount, total,
            memo: 'Invoice ' + invoiceNo,
        });
    } catch (err) {
        return badRequest('Invoice saved but ledger posting failed: ' + err.message);
    }

    return json({ ok: true, id: invoiceId, invoice_no: invoiceNo });
}
