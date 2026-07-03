import { json } from '../_utils.js';

export async function onRequestGet(context) {
    const { env } = context;
    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);

    const revenue = await env.DB.prepare(
        `SELECT COALESCE(SUM(amount),0) as v FROM payments WHERE payment_date BETWEEN ? AND ?`
    ).bind(monthStart, monthEnd).first();

    const outstanding = await env.DB.prepare(
        `SELECT COALESCE(SUM(total - amount_paid),0) as v FROM invoices WHERE status IN ('unpaid','partial','overdue')`
    ).first();

    const outstandingPayable = await env.DB.prepare(
        `SELECT COALESCE(SUM(total - amount_paid),0) as v FROM bills WHERE status IN ('unpaid','partial','overdue')`
    ).first();

    const expenses = await env.DB.prepare(
        `SELECT COALESCE(SUM(amount),0) as v FROM expenses WHERE expense_date BETWEEN ? AND ?`
    ).bind(monthStart, monthEnd).first();

    const overdueCount = await env.DB.prepare(
        `SELECT COUNT(*) as v FROM invoices WHERE status = 'overdue'`
    ).first();

    const activeEmployees = await env.DB.prepare(
        `SELECT COUNT(*) as v FROM employees WHERE status = 'active'`
    ).first();

    const pendingLeave = await env.DB.prepare(
        `SELECT COUNT(*) as v FROM leave_requests WHERE status = 'pending'`
    ).first();

    const recentInvoices = await env.DB.prepare(`
        SELECT i.*, c.name AS customer_name FROM invoices i
        JOIN customers c ON c.id = i.customer_id
        ORDER BY i.created_at DESC LIMIT 6
    `).all();

    const recentPayments = await env.DB.prepare(`
        SELECT p.*, i.invoice_no, c.name AS customer_name FROM payments p
        JOIN invoices i ON i.id = p.invoice_id
        JOIN customers c ON c.id = i.customer_id
        ORDER BY p.created_at DESC LIMIT 6
    `).all();

    return json({
        revenue_month: revenue.v,
        outstanding: outstanding.v,
        outstanding_payable: outstandingPayable.v,
        expenses_month: expenses.v,
        overdue_count: overdueCount.v,
        active_employees: activeEmployees.v,
        pending_leave: pendingLeave.v,
        recent_invoices: recentInvoices.results,
        recent_payments: recentPayments.results,
    });
}
