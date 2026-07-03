import { json, badRequest, nextDocNo } from '../_utils.js';

export async function onRequestGet(context) {
    const { request, env } = context;
    const status = new URL(request.url).searchParams.get('status');

    let query = `SELECT q.*, c.name AS customer_name FROM quotations q JOIN customers c ON c.id = q.customer_id`;
    const binds = [];
    if (status) {
        query += ` WHERE q.status = ?`;
        binds.push(status);
    }
    query += ` ORDER BY q.quote_date DESC, q.id DESC`;

    const rows = await env.DB.prepare(query).bind(...binds).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const { customer_id, quote_date, valid_until = null, tax_percent = 0, notes = '', items = [] } = body;

    if (!customer_id || !quote_date) return badRequest('customer_id and quote_date are required');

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

    const quoteNo = await nextDocNo(env, 'quotations', 'quote_no', 'QUO');

    const result = await env.DB.prepare(
        `INSERT INTO quotations (quote_no, customer_id, quote_date, valid_until, subtotal, tax_percent, tax_amount, total, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(quoteNo, customer_id, quote_date, valid_until, subtotal, tax_percent, taxAmount, total, notes).run();

    const quotationId = result.meta.last_row_id;

    for (const li of lineItems) {
        await env.DB.prepare(
            `INSERT INTO quotation_items (quotation_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?)`
        ).bind(quotationId, ...li).run();
    }

    return json({ ok: true, id: quotationId, quote_no: quoteNo });
}
