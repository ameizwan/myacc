import { json } from '../../../_utils.js';

// No-login lookup by unguessable share token — only the fields a customer
// needs to view/pay their invoice are returned (no internal IDs, no other
// customer contact details beyond what's already printed on the invoice).
export async function onRequestGet(context) {
    const { env, params } = context;
    const token = params.token;

    const invoice = await env.DB.prepare(
        `SELECT i.id, i.invoice_no, i.invoice_date, i.due_date, i.status, i.subtotal, i.tax_percent,
                i.tax_amount, i.total, i.amount_paid, i.notes, c.name AS customer_name, c.company
         FROM invoices i JOIN customers c ON c.id = i.customer_id WHERE i.share_token = ?`
    ).bind(token).first();

    if (!invoice) return json({ error: 'Not found' }, 404);

    const [items, payments, bankAccounts, settings] = await Promise.all([
        env.DB.prepare(`SELECT description, qty, unit_price, line_total FROM invoice_items WHERE invoice_id = ?`).bind(invoice.id).all(),
        env.DB.prepare(`SELECT payment_date, amount, method FROM payments WHERE invoice_id = ? ORDER BY payment_date`).bind(invoice.id).all(),
        env.DB.prepare(`SELECT name, account_number, bank_name FROM bank_accounts ORDER BY id`).all(),
        env.DB.prepare(`SELECT company_name, logo_data_url FROM settings WHERE id = 1`).first(),
    ]);

    delete invoice.id;

    return json({
        ...invoice,
        items: items.results,
        payments: payments.results,
        bank_accounts: bankAccounts.results,
        settings: settings || { company_name: 'My Accounting', logo_data_url: null },
    });
}
