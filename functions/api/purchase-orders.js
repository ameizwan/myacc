import { json, badRequest, nextDocNo } from '../_utils.js';

export async function onRequestGet(context) {
    const { request, env } = context;
    const status = new URL(request.url).searchParams.get('status');

    let query = `SELECT po.*, s.name AS supplier_name FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id`;
    const binds = [];
    if (status) {
        query += ` WHERE po.status = ?`;
        binds.push(status);
    }
    query += ` ORDER BY po.po_date DESC, po.id DESC`;

    const rows = await env.DB.prepare(query).bind(...binds).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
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

    const poNo = await nextDocNo(env, 'purchase_orders', 'po_no', 'PO');

    const result = await env.DB.prepare(
        `INSERT INTO purchase_orders (po_no, supplier_id, po_date, valid_until, subtotal, tax_percent, tax_amount, total, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(poNo, supplier_id, po_date, valid_until, subtotal, tax_percent, taxAmount, total, notes).run();

    const poId = result.meta.last_row_id;

    for (const li of lineItems) {
        await env.DB.prepare(
            `INSERT INTO purchase_order_items (purchase_order_id, account_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(poId, li.account_id, li.description, li.qty, li.unit_price, li.line_total).run();
    }

    return json({ ok: true, id: poId, po_no: poNo });
}
