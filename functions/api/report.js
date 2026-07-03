import { json, badRequest } from '../_utils.js';

export async function onRequestGet(context) {
    const { request, env } = context;
    const month = new URL(request.url).searchParams.get('month');
    if (!month) return badRequest('month (YYYY-MM) query param is required');

    const start = `${month}-01`;
    const [y, m] = month.split('-').map(Number);
    const end = new Date(y, m, 0).toISOString().slice(0, 10);

    const payments = await env.DB.prepare(`
        SELECT p.payment_date, p.amount, p.method, p.reference, i.invoice_no, c.name AS customer_name
        FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN customers c ON c.id = i.customer_id
        WHERE p.payment_date BETWEEN ? AND ? ORDER BY p.payment_date ASC
    `).bind(start, end).all();

    const expenses = await env.DB.prepare(`
        SELECT e.expense_date, e.amount, e.description, cat.name AS category_name
        FROM expenses e LEFT JOIN categories cat ON cat.id = e.category_id
        WHERE e.expense_date BETWEEN ? AND ? ORDER BY e.expense_date ASC
    `).bind(start, end).all();

    const invoices = await env.DB.prepare(`
        SELECT i.invoice_no, i.invoice_date, i.due_date, i.total, i.amount_paid, i.status, c.name AS customer_name
        FROM invoices i JOIN customers c ON c.id = i.customer_id
        WHERE i.invoice_date BETWEEN ? AND ? ORDER BY i.invoice_date ASC
    `).bind(start, end).all();

    const totalRevenue = payments.results.reduce((s, p) => s + p.amount, 0);
    const totalExpenses = expenses.results.reduce((s, e) => s + e.amount, 0);
    const totalInvoiced = invoices.results.reduce((s, i) => s + i.total, 0);

    return json({
        month, start, end,
        payments: payments.results,
        expenses: expenses.results,
        invoices: invoices.results,
        total_revenue: totalRevenue,
        total_expenses: totalExpenses,
        total_invoiced: totalInvoiced,
        net: totalRevenue - totalExpenses,
    });
}
