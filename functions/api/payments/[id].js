import { json, recalcInvoiceStatus, deleteJournalEntry } from '../../_utils.js';

export async function onRequestDelete(context) {
    const { env, params } = context;
    const id = params.id;

    const p = await env.DB.prepare(`SELECT * FROM payments WHERE id = ?`).bind(id).first();
    if (!p) return json({ error: 'Not found' }, 404);

    await deleteJournalEntry(env, 'payment', id);
    await env.DB.prepare(`DELETE FROM payments WHERE id = ?`).bind(id).run();
    await env.DB.prepare(`UPDATE invoices SET amount_paid = amount_paid - ? WHERE id = ?`).bind(p.amount, p.invoice_id).run();
    await recalcInvoiceStatus(env, p.invoice_id);

    return json({ ok: true });
}
