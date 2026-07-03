import { json, badRequest, recalcBillStatus, deleteJournalEntry } from '../../_utils.js';
import { postBillJournalEntry } from '../bills.js';

export async function onRequestGet(context) {
    const { env, params } = context;
    const id = params.id;

    const bill = await env.DB.prepare(
        `SELECT b.*, s.name AS supplier_name, s.company, s.email, s.phone, s.address
         FROM bills b JOIN suppliers s ON s.id = b.supplier_id WHERE b.id = ?`
    ).bind(id).first();

    if (!bill) return json({ error: 'Not found' }, 404);

    const items = await env.DB.prepare(`
        SELECT bi.*, ca.code AS account_code, ca.name AS account_name
        FROM bill_items bi JOIN chart_of_accounts ca ON ca.id = bi.account_id
        WHERE bi.bill_id = ?
    `).bind(id).all();

    return json({ ...bill, items: items.results });
}

export async function onRequestPut(context) {
    const { request, env, params } = context;
    const id = params.id;
    const body = await request.json().catch(() => ({}));
    const { supplier_id, bill_date, due_date = null, tax_percent = 0, notes = '', items = [] } = body;

    if (!supplier_id || !bill_date) return badRequest('supplier_id and bill_date are required');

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
        `UPDATE bills SET supplier_id=?, bill_date=?, due_date=?, subtotal=?, tax_percent=?, tax_amount=?, total=?, notes=? WHERE id=?`
    ).bind(supplier_id, bill_date, due_date, subtotal, tax_percent, taxAmount, total, notes, id).run();

    await env.DB.prepare(`DELETE FROM bill_items WHERE bill_id=?`).bind(id).run();
    for (const li of lineItems) {
        await env.DB.prepare(
            `INSERT INTO bill_items (bill_id, account_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(id, li.account_id, li.description, li.qty, li.unit_price, li.line_total).run();
    }

    await recalcBillStatus(env, id);

    const billRow = await env.DB.prepare(`SELECT bill_no FROM bills WHERE id = ?`).bind(id).first();
    await deleteJournalEntry(env, 'bill', id);
    try {
        await postBillJournalEntry(env, {
            billId: id, bill_date, items: lineItems, taxAmount, total,
            memo: 'Bill ' + (billRow ? billRow.bill_no : id),
        });
    } catch (err) {
        return badRequest('Bill updated but ledger posting failed: ' + err.message);
    }

    return json({ ok: true });
}

export async function onRequestDelete(context) {
    const { env, params } = context;
    const pays = await env.DB.prepare(`SELECT id FROM bill_payments WHERE bill_id = ?`).bind(params.id).all();
    for (const p of pays.results) {
        await deleteJournalEntry(env, 'bill_payment', p.id);
    }
    await deleteJournalEntry(env, 'bill', params.id);
    await env.DB.prepare(`DELETE FROM bill_items WHERE bill_id = ?`).bind(params.id).run();
    await env.DB.prepare(`DELETE FROM bill_payments WHERE bill_id = ?`).bind(params.id).run();
    await env.DB.prepare(`DELETE FROM bills WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
