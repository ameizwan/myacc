import { json, recalcBillStatus, deleteJournalEntry } from '../../_utils.js';

export async function onRequestDelete(context) {
    const { env, params } = context;
    const id = params.id;

    const p = await env.DB.prepare(`SELECT * FROM bill_payments WHERE id = ?`).bind(id).first();
    if (!p) return json({ error: 'Not found' }, 404);

    await deleteJournalEntry(env, 'bill_payment', id);
    await env.DB.prepare(`DELETE FROM bill_payments WHERE id = ?`).bind(id).run();
    await env.DB.prepare(`UPDATE bills SET amount_paid = amount_paid - ? WHERE id = ?`).bind(p.amount, p.bill_id).run();
    await recalcBillStatus(env, p.bill_id);

    return json({ ok: true });
}
