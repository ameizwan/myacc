import { json, badRequest, nextDocNo, recalcBillStatus, postJournalEntry, getAccountId, ACCOUNT_CODES } from '../_utils.js';

export async function postBillJournalEntry(env, { billId, bill_date, items, taxAmount, total, memo }) {
    const cache = new Map();

    const byAccount = new Map();
    for (const it of items) {
        byAccount.set(it.account_id, (byAccount.get(it.account_id) || 0) + it.line_total);
    }

    const lines = [];
    for (const [accountId, amount] of byAccount.entries()) {
        lines.push({ account_id: accountId, debit: amount, credit: 0 });
    }
    if (taxAmount > 0) {
        lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.PURCHASE_TAX_EXPENSE, cache), debit: taxAmount, credit: 0 });
    }
    lines.push({ account_id: await getAccountId(env, ACCOUNT_CODES.AP, cache), debit: 0, credit: total });

    await postJournalEntry(env, {
        entry_date: bill_date,
        memo,
        source_type: 'bill',
        source_id: billId,
        lines,
    });
}

export async function onRequestGet(context) {
    const { request, env } = context;
    const status = new URL(request.url).searchParams.get('status');

    let query = `SELECT b.*, s.name AS supplier_name FROM bills b JOIN suppliers s ON s.id = b.supplier_id`;
    const binds = [];
    if (status) {
        query += ` WHERE b.status = ?`;
        binds.push(status);
    }
    query += ` ORDER BY b.bill_date DESC, b.id DESC`;

    const rows = await env.DB.prepare(query).bind(...binds).all();
    return json(rows.results);
}

export async function onRequestPost(context) {
    const { request, env } = context;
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

    const billNo = await nextDocNo(env, 'bills', 'bill_no', 'BILL');

    const result = await env.DB.prepare(
        `INSERT INTO bills (bill_no, supplier_id, bill_date, due_date, subtotal, tax_percent, tax_amount, total, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(billNo, supplier_id, bill_date, due_date, subtotal, tax_percent, taxAmount, total, notes).run();

    const billId = result.meta.last_row_id;

    for (const li of lineItems) {
        await env.DB.prepare(
            `INSERT INTO bill_items (bill_id, account_id, description, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(billId, li.account_id, li.description, li.qty, li.unit_price, li.line_total).run();
    }

    await recalcBillStatus(env, billId);

    try {
        await postBillJournalEntry(env, {
            billId, bill_date, items: lineItems, taxAmount, total,
            memo: 'Bill ' + billNo,
        });
    } catch (err) {
        return badRequest('Bill saved but ledger posting failed: ' + err.message);
    }

    return json({ ok: true, id: billId, bill_no: billNo });
}
