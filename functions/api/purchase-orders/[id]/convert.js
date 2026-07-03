import { json, badRequest, nextDocNo } from '../../../_utils.js';
import { postBillJournalEntry } from '../../bills.js';

export async function onRequestPost(context) {
    const { env, params } = context;
    const id = params.id;

    const po = await env.DB.prepare(`SELECT * FROM purchase_orders WHERE id = ?`).bind(id).first();
    if (!po) return json({ error: 'Purchase order not found' }, 404);

    const billNo = await nextDocNo(env, 'bills', 'bill_no', 'BILL');
    const today = new Date().toISOString().slice(0, 10);
    const dueDate = new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10);

    const result = await env.DB.prepare(
        `INSERT INTO bills (bill_no, supplier_id, purchase_order_id, bill_date, due_date, subtotal, tax_percent, tax_amount, total, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(billNo, po.supplier_id, po.id, today, dueDate, po.subtotal, po.tax_percent, po.tax_amount, po.total, po.notes).run();

    const billId = result.meta.last_row_id;

    const items = await env.DB.prepare(`SELECT * FROM purchase_order_items WHERE purchase_order_id = ?`).bind(id).all();
    const lineItems = [];
    for (const it of items.results) {
        await env.DB.prepare(
            `INSERT INTO bill_items (bill_id, account_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(billId, it.account_id, it.description, it.qty, it.unit_price, it.line_total).run();
        lineItems.push({ account_id: it.account_id, description: it.description, qty: it.qty, unit_price: it.unit_price, line_total: it.line_total });
    }

    await env.DB.prepare(`UPDATE purchase_orders SET status = 'converted' WHERE id = ?`).bind(id).run();

    try {
        await postBillJournalEntry(env, {
            billId, bill_date: today, items: lineItems, taxAmount: po.tax_amount, total: po.total,
            memo: 'Bill ' + billNo + ' (from PO ' + po.po_no + ')',
        });
    } catch (err) {
        return badRequest('Bill created but ledger posting failed: ' + err.message);
    }

    return json({ ok: true, bill_id: billId, bill_no: billNo });
}
