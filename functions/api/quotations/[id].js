import { json, badRequest } from '../../_utils.js';

export async function onRequestGet(context) {
    const { env, params } = context;
    const id = params.id;

    const quotation = await env.DB.prepare(
        `SELECT q.*, c.name AS customer_name FROM quotations q JOIN customers c ON c.id = q.customer_id WHERE q.id = ?`
    ).bind(id).first();

    if (!quotation) return json({ error: 'Not found' }, 404);

    const items = await env.DB.prepare(`SELECT * FROM quotation_items WHERE quotation_id = ?`).bind(id).all();

    return json({ ...quotation, items: items.results });
}

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const id = params.id;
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

    await env.DB.prepare(
        `UPDATE quotations SET customer_id=?, quote_date=?, valid_until=?, subtotal=?, tax_percent=?, tax_amount=?, total=?, notes=? WHERE id=?`
    ).bind(customer_id, quote_date, valid_until, subtotal, tax_percent, taxAmount, total, notes, id).run();

    await env.DB.prepare(`DELETE FROM quotation_items WHERE quotation_id=?`).bind(id).run();
    for (const li of lineItems) {
        await env.DB.prepare(
            `INSERT INTO quotation_items (quotation_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?)`
        ).bind(id, ...li).run();
    }

    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    await env.DB.prepare(`DELETE FROM quotation_items WHERE quotation_id = ?`).bind(params.id).run();
    await env.DB.prepare(`DELETE FROM quotations WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
