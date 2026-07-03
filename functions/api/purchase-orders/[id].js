import { json, badRequest } from '../../_utils.js';

export async function onRequestGet(context) {
    const { env, params } = context;
    const id = params.id;

    const po = await env.DB.prepare(
        `SELECT po.*, s.name AS supplier_name FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.id = ?`
    ).bind(id).first();

    if (!po) return json({ error: 'Not found' }, 404);

    const items = await env.DB.prepare(`
        SELECT poi.*, ca.code AS account_code, ca.name AS account_name
        FROM purchase_order_items poi JOIN chart_of_accounts ca ON ca.id = poi.account_id
        WHERE poi.purchase_order_id = ?
    `).bind(id).all();

    return json({ ...po, items: items.results });
}

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const id = params.id;
    const body = await request.json().catch(() => ({}));
    const { supplier_id, po_date, valid_until = null, tax_percent = 0, notes = '', items = [] } = body;

    if (!supplier_id || !po_date) return badRequest('supplier_id and po_date are required');

    let subtotal = 0;
    const lineItems = [];
    for (const it of items) {
        const desc = (it.description || '').trim();
        if (!desc) continue;
        if (!it.account_id) return badRequest('Each line item requires an account_id');
        const qty = Number(it.qty) || 0;
        const price = Number(it.unit_price) || 0;
        const lineTotal = qty * price;
        subtotal += lineTotal;
        lineItems.push({ account_id: it.account_id, description: desc, qty, unit_price: price, line_total: lineTotal });
    }
    if (!lineItems.length) return badRequest('At least one line item is required');

    const taxAmount = subtotal * (Number(tax_percent) / 100);
    const total = subtotal + taxAmount;

    await env.DB.prepare(
        `UPDATE purchase_orders SET supplier_id=?, po_date=?, valid_until=?, subtotal=?, tax_percent=?, tax_amount=?, total=?, notes=? WHERE id=?`
    ).bind(supplier_id, po_date, valid_until, subtotal, tax_percent, taxAmount, total, notes, id).run();

    await env.DB.prepare(`DELETE FROM purchase_order_items WHERE purchase_order_id=?`).bind(id).run();
    for (const li of lineItems) {
        await env.DB.prepare(
            `INSERT INTO purchase_order_items (purchase_order_id, account_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(id, li.account_id, li.description, li.qty, li.unit_price, li.line_total).run();
    }

    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    await env.DB.prepare(`DELETE FROM purchase_order_items WHERE purchase_order_id = ?`).bind(params.id).run();
    await env.DB.prepare(`DELETE FROM purchase_orders WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
