import { json, generateToken } from '../../../_utils.js';

// Creates (or returns the existing) public share token for an invoice, so
// staff can hand a customer a no-login link to view it and see how to pay.
export async function onRequestPost(context) {
    const { env, params } = context;
    const id = params.id;

    const invoice = await env.DB.prepare(`SELECT id, share_token FROM invoices WHERE id = ?`).bind(id).first();
    if (!invoice) return json({ error: 'Not found' }, 404);

    let token = invoice.share_token;
    if (!token) {
        token = generateToken();
        await env.DB.prepare(`UPDATE invoices SET share_token = ? WHERE id = ?`).bind(token, id).run();
    }
    return json({ token });
}

// Revokes the existing link (a fresh one is minted next time share is requested).
export async function onRequestDelete(context) {
    const { env, params } = context;
    await env.DB.prepare(`UPDATE invoices SET share_token = NULL WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
