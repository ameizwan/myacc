// ===================== Core helpers =====================

const CURRENCY = 'RM';

function money(n) {
    return CURRENCY + ' ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function esc(str) {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
}

async function api(path, options = {}) {
    const opts = Object.assign({ credentials: 'include', headers: { 'Content-Type': 'application/json' } }, options);
    const res = await fetch('/api' + path, opts);
    if (res.status === 401) {
        showLogin();
        throw new Error('Unauthorized');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.error || 'Request failed');
    }
    return data;
}

function showSection(id) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active-section'));
    const target = document.getElementById(id);
    if (target) target.classList.add('active-section');
    document.querySelectorAll('#navLinks a').forEach(a => a.classList.toggle('active', a.dataset.target === id));
    window.scrollTo(0, 0);
    loadSection(id);
}

function showLogin() {
    document.getElementById('appShell').style.display = 'none';
    document.getElementById('loginScreen').style.display = 'flex';
}

let CURRENT_USER = null;

function showApp(user) {
    document.getElementById('loginScreen').style.display = 'none';
    document.getElementById('appShell').style.display = 'flex';
    document.getElementById('userName').textContent = user.name;
    CURRENT_USER = user;
    document.body.classList.toggle('role-admin', user.role === 'admin');
}

// ===================== Init =====================

document.addEventListener('DOMContentLoaded', async () => {
    // Nav clicks (delegated so it works from any [data-target] link anywhere, including buttons)
    document.body.addEventListener('click', (e) => {
        const link = e.target.closest('[data-target]');
        if (link && link.tagName === 'A' && !link.closest('#invoiceFilters') && !link.closest('#quoteFilters') && !link.closest('#leaveFilters')) {
            e.preventDefault();
            showSection(link.dataset.target);
        }
    });

    document.getElementById('logoutBtn').addEventListener('click', async () => {
        await api('/logout', { method: 'POST' }).catch(() => {});
        showLogin();
    });

    document.getElementById('loginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;
        const errEl = document.getElementById('loginError');
        errEl.style.display = 'none';
        try {
            const res = await fetch('/api/login', {
                method: 'POST', credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Login failed');
            showApp(data);
            showSection('dashboard');
        } catch (err) {
            errEl.textContent = err.message;
            errEl.style.display = 'block';
        }
    });

    wireCustomers();
    wireInvoices();
    wireQuotations();
    wirePayments();
    wireExpenses();
    wireReports();
    wireAccounts();
    wireJournal();
    wireSuppliers();
    wirePurchaseOrders();
    wireBills();
    wireBillPayments();
    wireBankAccounts();
    wireUsers();
    wireEmployees();
    wireLeave();
    wirePayroll();
    wireSettings();

    try {
        const { user } = await api('/session');
        showApp(user);
        showSection('dashboard');
        loadBranding();
    } catch {
        showLogin();
    }
});

function loadSection(id) {
    const loaders = {
        dashboard: loadDashboard,
        customers: loadCustomers,
        invoices: () => loadInvoices(''),
        quotations: () => loadQuotations(''),
        payments: loadPayments,
        expenses: loadExpenses,
        employees: loadEmployees,
        leave: () => loadLeave(''),
        payroll: loadPayrollInit,
        settings: loadSettingsSection,
        chartOfAccounts: loadAccounts,
        journal: () => loadJournal(''),
        reports: loadReportsSection,
        suppliers: loadSuppliers,
        purchaseOrders: () => loadPurchaseOrders(''),
        bills: () => loadBills(''),
        billPayments: loadBillPayments,
        bankAccounts: loadBankAccounts,
        users: loadUsers,
    };
    if (loaders[id]) loaders[id]();
}

// ===================== Dashboard =====================

async function loadDashboard() {
    const d = await api('/dashboard');
    const now = new Date();
    document.getElementById('dashSubtitle').textContent = 'Overview for ' + now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

    document.getElementById('dashCards').innerHTML = `
        <div class="card green"><div class="label">Revenue (This Month)</div><div class="value">${money(d.revenue_month)}</div></div>
        <div class="card red"><div class="label">Outstanding</div><div class="value">${money(d.outstanding)}</div></div>
        <div class="card red"><div class="label">Outstanding Payable</div><div class="value">${money(d.outstanding_payable)}</div></div>
        <div class="card amber"><div class="label">Expenses (This Month)</div><div class="value">${money(d.expenses_month)}</div></div>
        <div class="card blue"><div class="label">Overdue Invoices</div><div class="value">${d.overdue_count}</div></div>
        <div class="card"><div class="label">Active Employees</div><div class="value">${d.active_employees}</div></div>
        <div class="card amber"><div class="label">Pending Leave Requests</div><div class="value">${d.pending_leave}</div></div>
    `;

    const invTable = document.getElementById('dashInvoicesTable');
    if (d.recent_invoices.length) {
        invTable.innerHTML = '<tr><th>Invoice #</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th></tr>' +
            d.recent_invoices.map(i => `<tr><td>${esc(i.invoice_no)}</td><td>${esc(i.customer_name)}</td><td>${esc(i.invoice_date)}</td><td>${money(i.total)}</td><td><span class="badge ${i.status}">${i.status}</span></td></tr>`).join('');
    } else {
        invTable.innerHTML = '<tr><td class="empty-state">No invoices yet.</td></tr>';
    }

    const payTable = document.getElementById('dashPaymentsTable');
    if (d.recent_payments.length) {
        payTable.innerHTML = '<tr><th>Date</th><th>Invoice #</th><th>Customer</th><th>Amount</th><th>Method</th></tr>' +
            d.recent_payments.map(p => `<tr><td>${esc(p.payment_date)}</td><td>${esc(p.invoice_no)}</td><td>${esc(p.customer_name)}</td><td>${money(p.amount)}</td><td>${esc(p.method.replace('_',' '))}</td></tr>`).join('');
    } else {
        payTable.innerHTML = '<tr><td class="empty-state">No payments recorded yet.</td></tr>';
    }
}

// ===================== Customers =====================

function wireCustomers() {
    document.getElementById('customerForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
            await api('/customers', { method: 'POST', body: JSON.stringify({
                name: f.name.value, company: f.company.value, email: f.email.value,
                phone: f.phone.value, address: f.address.value,
            })});
            f.reset();
            loadCustomers();
        } catch (err) {
            alert('Could not add customer: ' + err.message);
        }
    });

    document.getElementById('customersTable').addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-delete-customer]');
        if (btn && confirm('Delete this customer?')) {
            await api('/customers?id=' + btn.dataset.deleteCustomer, { method: 'DELETE' });
            loadCustomers();
        }
    });
}

let CUSTOMERS_CACHE = [];

async function loadCustomers() {
    const rows = await api('/customers');
    CUSTOMERS_CACHE = rows;
    document.getElementById('customersCount').textContent = `All Customers (${rows.length})`;
    const table = document.getElementById('customersTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Name</th><th>Company</th><th>Email</th><th>Phone</th><th></th></tr>' +
            rows.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.company)}</td><td>${esc(c.email)}</td><td>${esc(c.phone)}</td>
                <td><button class="btn danger small" data-delete-customer="${c.id}">Delete</button></td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No customers yet.</td></tr>';
    }
}

async function ensureCustomersLoaded() {
    if (!CUSTOMERS_CACHE.length) CUSTOMERS_CACHE = await api('/customers');
    return CUSTOMERS_CACHE;
}

function customerOptions(selectedId) {
    return '<option value="">Select customer...</option>' + CUSTOMERS_CACHE.map(c =>
        `<option value="${c.id}" ${selectedId == c.id ? 'selected' : ''}>${esc(c.name)}${c.company ? ' (' + esc(c.company) + ')' : ''}</option>`
    ).join('');
}

// ===================== Invoices =====================

function wireInvoices() {
    document.getElementById('invoiceFilters').addEventListener('click', (e) => {
        const link = e.target.closest('[data-status]');
        if (link) { e.preventDefault(); loadInvoices(link.dataset.status); }
    });

    document.getElementById('newInvoiceBtn').addEventListener('click', async () => {
        await ensureCustomersLoaded();
        openInvoiceForm(null);
    });

    document.getElementById('invoicesTable').addEventListener('click', async (e) => {
        const editBtn = e.target.closest('[data-edit-invoice]');
        const pdfBtn = e.target.closest('[data-pdf-invoice]');
        if (editBtn) {
            await ensureCustomersLoaded();
            const inv = await api('/invoices/' + editBtn.dataset.editInvoice);
            openInvoiceForm(inv);
        }
        if (pdfBtn) {
            const inv = await api('/invoices/' + pdfBtn.dataset.pdfInvoice);
            generateInvoicePdf(inv);
        }
        const shareBtn = e.target.closest('[data-share-invoice]');
        if (shareBtn) {
            const { token } = await api('/invoices/' + shareBtn.dataset.shareInvoice + '/share', { method: 'POST' });
            const link = `${window.location.origin}/invoice.html?token=${token}`;
            try {
                await navigator.clipboard.writeText(link);
                alert('Customer link copied to clipboard:\n' + link);
            } catch {
                prompt('Copy this customer link:', link);
            }
            loadInvoices('');
        }
        const revokeBtn = e.target.closest('[data-revoke-invoice]');
        if (revokeBtn && confirm('Revoke this customer link? The old link will stop working; you can generate a new one anytime.')) {
            await api('/invoices/' + revokeBtn.dataset.revokeInvoice + '/share', { method: 'DELETE' });
            loadInvoices('');
        }
    });

    document.getElementById('invoiceAddRow').addEventListener('click', () => addInvoiceItemRow());
    document.getElementById('invoiceTaxPercent').addEventListener('input', recalcInvoiceTotals);

    document.getElementById('invoiceForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('invoiceEditId').value;
        const customerId = document.getElementById('invoiceCustomer').value;
        if (!customerId) { alert('Please select a customer.'); return; }
        const items = [...document.querySelectorAll('#invoiceItemsBody tr')].map(row => ({
            description: row.querySelector('.item-desc').value,
            qty: row.querySelector('.item-qty').value,
            unit_price: row.querySelector('.item-price').value,
        }));
        const payload = {
            customer_id: customerId,
            invoice_date: document.getElementById('invoiceDate').value,
            due_date: document.getElementById('invoiceDueDate').value || null,
            tax_percent: document.getElementById('invoiceTaxPercent').value,
            notes: document.getElementById('invoiceNotes').value,
            items,
        };
        const submitBtn = e.target.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
            if (id) {
                await api('/invoices/' + id, { method: 'PUT', body: JSON.stringify(payload) });
            } else {
                await api('/invoices', { method: 'POST', body: JSON.stringify(payload) });
            }
            showSection('invoices');
        } catch (err) {
            alert('Could not save invoice: ' + err.message);
        } finally {
            submitBtn.disabled = false;
        }
    });
}

function openInvoiceForm(inv) {
    document.getElementById('invoiceFormTitle').textContent = inv ? 'Edit Invoice ' + inv.invoice_no : 'New Invoice';
    document.getElementById('invoiceEditId').value = inv ? inv.id : '';
    document.getElementById('invoiceCustomer').innerHTML = customerOptions(inv ? inv.customer_id : null);
    document.getElementById('invoiceTaxPercent').value = inv ? inv.tax_percent : 0;
    document.getElementById('invoiceDate').value = inv ? inv.invoice_date : new Date().toISOString().slice(0, 10);
    document.getElementById('invoiceDueDate').value = inv ? (inv.due_date || '') : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    document.getElementById('invoiceNotes').value = inv ? (inv.notes || '') : '';

    const body = document.getElementById('invoiceItemsBody');
    body.innerHTML = '';
    const rows = (inv && inv.items && inv.items.length) ? inv.items : [{ description: '', qty: 1, unit_price: 0 }];
    rows.forEach(r => addInvoiceItemRow(r));
    recalcInvoiceTotals();

    document.querySelectorAll('.section').forEach(s => s.classList.remove('active-section'));
    document.getElementById('invoiceFormSection').classList.add('active-section');
    window.scrollTo(0, 0);
}

function addInvoiceItemRow(data = { description: '', qty: 1, unit_price: 0 }) {
    const body = document.getElementById('invoiceItemsBody');
    const row = document.createElement('tr');
    row.innerHTML = `
        <td><input type="text" class="item-desc" value="${esc(data.description)}"></td>
        <td><input type="number" step="0.01" class="item-qty" value="${data.qty}"></td>
        <td><input type="number" step="0.01" class="item-price" value="${data.unit_price}"></td>
        <td class="line-total">0.00</td>
        <td><button type="button" class="btn secondary small remove-row">✕</button></td>
    `;
    body.appendChild(row);
    row.querySelector('.remove-row').addEventListener('click', () => {
        if (document.querySelectorAll('#invoiceItemsBody tr').length > 1) { row.remove(); recalcInvoiceTotals(); }
    });
    row.querySelectorAll('.item-qty, .item-price').forEach(inp => inp.addEventListener('input', recalcInvoiceTotals));
}

function recalcInvoiceTotals() {
    let subtotal = 0;
    document.querySelectorAll('#invoiceItemsBody tr').forEach(row => {
        const qtyInp = row.querySelector('.item-qty'); if (!qtyInp) return;
        const qty = parseFloat(qtyInp.value) || 0;
        const price = parseFloat(row.querySelector('.item-price').value) || 0;
        const lineTotal = qty * price;
        row.querySelector('.line-total').textContent = lineTotal.toFixed(2);
        subtotal += lineTotal;
    });
    const taxPercent = parseFloat(document.getElementById('invoiceTaxPercent').value) || 0;
    const tax = subtotal * (taxPercent / 100);
    document.getElementById('invoiceSubtotal').textContent = subtotal.toFixed(2);
    document.getElementById('invoiceTax').textContent = tax.toFixed(2);
    document.getElementById('invoiceTotal').textContent = (subtotal + tax).toFixed(2);
}

async function loadInvoices(status) {
    document.querySelectorAll('#invoiceFilters a').forEach(a => a.classList.toggle('secondary', a.dataset.status !== status));
    const rows = await api('/invoices' + (status ? '?status=' + status : ''));
    const table = document.getElementById('invoicesTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Invoice #</th><th>Customer</th><th>Date</th><th>Due</th><th>Total</th><th>Paid</th><th>Status</th><th></th></tr>' +
            rows.map(i => `<tr><td>${esc(i.invoice_no)}</td><td>${esc(i.customer_name)}</td><td>${esc(i.invoice_date)}</td><td>${esc(i.due_date||'')}</td>
                <td>${money(i.total)}</td><td>${money(i.amount_paid)}</td><td><span class="badge ${i.status}">${i.status}</span></td>
                <td><button class="btn secondary small" data-edit-invoice="${i.id}">Edit</button> <button class="btn secondary small" data-pdf-invoice="${i.id}">PDF</button> <button class="btn secondary small" data-share-invoice="${i.id}">Share Link</button>
                ${i.share_token ? `<button class="btn danger small" data-revoke-invoice="${i.id}">Revoke Link</button>` : ''}</td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No invoices found.</td></tr>';
    }
}

function addLetterhead(doc, x = 14, y = 16) {
    if (BRAND.logo_data_url) {
        try {
            const format = BRAND.logo_data_url.includes('image/png') ? 'PNG' : 'JPEG';
            doc.addImage(BRAND.logo_data_url, format, x, y - 10, 0, 14);
            x += 46;
        } catch {
            // if the browser can't decode it (e.g. SVG — jsPDF only supports raster formats), just skip the image
        }
    }
    return x;
}

function generateInvoicePdf(inv) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const textX = addLetterhead(doc);
    doc.setFontSize(11); doc.text(BRAND.company_name || 'My Accounting', textX, 16);
    doc.setFontSize(18); doc.text('INVOICE', 14, 28);
    doc.setFontSize(10); doc.text(inv.invoice_no, 14, 35);
    doc.text('Status: ' + inv.status, 14, 40);

    doc.setFontSize(10);
    doc.text('Bill To:', 14, 52);
    doc.text(inv.customer_name || '', 14, 57);
    if (inv.company) doc.text(inv.company, 14, 62);
    doc.text('Invoice Date: ' + inv.invoice_date, 140, 52);
    doc.text('Due Date: ' + (inv.due_date || ''), 140, 57);

    doc.autoTable({
        startY: 70,
        head: [['Description', 'Qty', 'Unit Price', 'Line Total']],
        body: inv.items.map(it => [it.description, it.qty, money(it.unit_price), money(it.line_total)]),
    });

    let y = doc.lastAutoTable.finalY + 8;
    doc.text('Subtotal: ' + money(inv.subtotal), 140, y); y += 5;
    doc.text(`Tax (${inv.tax_percent}%): ` + money(inv.tax_amount), 140, y); y += 5;
    doc.setFont(undefined, 'bold');
    doc.text('Total: ' + money(inv.total), 140, y); y += 5;
    doc.setFont(undefined, 'normal');
    doc.text('Amount Paid: ' + money(inv.amount_paid), 140, y); y += 5;
    doc.text('Balance Due: ' + money(inv.total - inv.amount_paid), 140, y);

    if (inv.notes) {
        y += 12;
        doc.text('Notes: ' + inv.notes, 14, y);
    }

    doc.save(inv.invoice_no + '.pdf');
}

// ===================== Quotations =====================

function wireQuotations() {
    document.getElementById('quoteFilters').addEventListener('click', (e) => {
        const link = e.target.closest('[data-status]');
        if (link) { e.preventDefault(); loadQuotations(link.dataset.status); }
    });

    document.getElementById('newQuoteBtn').addEventListener('click', async () => {
        await ensureCustomersLoaded();
        openQuoteForm(null);
    });

    document.getElementById('quotationsTable').addEventListener('click', async (e) => {
        const editBtn = e.target.closest('[data-edit-quote]');
        const convertBtn = e.target.closest('[data-convert-quote]');
        if (editBtn) {
            await ensureCustomersLoaded();
            const q = await api('/quotations/' + editBtn.dataset.editQuote);
            openQuoteForm(q);
        }
        if (convertBtn && confirm('Convert this quotation to an invoice?')) {
            const res = await api('/quotations/' + convertBtn.dataset.convertQuote + '/convert', { method: 'POST' });
            await ensureCustomersLoaded();
            const inv = await api('/invoices/' + res.invoice_id);
            openInvoiceForm(inv);
        }
    });

    document.getElementById('quoteAddRow').addEventListener('click', () => addQuoteItemRow());
    document.getElementById('quoteTaxPercent').addEventListener('input', recalcQuoteTotals);

    document.getElementById('quoteForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('quoteEditId').value;
        const customerId = document.getElementById('quoteCustomer').value;
        if (!customerId) { alert('Please select a customer.'); return; }
        const items = [...document.querySelectorAll('#quoteItemsBody tr')].map(row => ({
            description: row.querySelector('.item-desc').value,
            qty: row.querySelector('.item-qty').value,
            unit_price: row.querySelector('.item-price').value,
        }));
        const payload = {
            customer_id: customerId,
            quote_date: document.getElementById('quoteDate').value,
            valid_until: document.getElementById('quoteValidUntil').value || null,
            tax_percent: document.getElementById('quoteTaxPercent').value,
            notes: document.getElementById('quoteNotes').value,
            items,
        };
        const submitBtn = e.target.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
            if (id) {
                await api('/quotations/' + id, { method: 'PUT', body: JSON.stringify(payload) });
            } else {
                await api('/quotations', { method: 'POST', body: JSON.stringify(payload) });
            }
            showSection('quotations');
        } catch (err) {
            alert('Could not save quotation: ' + err.message);
        } finally {
            submitBtn.disabled = false;
        }
    });
}

function openQuoteForm(q) {
    document.getElementById('quoteFormTitle').textContent = q ? 'Edit Quotation ' + q.quote_no : 'New Quotation';
    document.getElementById('quoteEditId').value = q ? q.id : '';
    document.getElementById('quoteCustomer').innerHTML = customerOptions(q ? q.customer_id : null);
    document.getElementById('quoteTaxPercent').value = q ? q.tax_percent : 0;
    document.getElementById('quoteDate').value = q ? q.quote_date : new Date().toISOString().slice(0, 10);
    document.getElementById('quoteValidUntil').value = q ? (q.valid_until || '') : new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    document.getElementById('quoteNotes').value = q ? (q.notes || '') : '';

    const body = document.getElementById('quoteItemsBody');
    body.innerHTML = '';
    const rows = (q && q.items && q.items.length) ? q.items : [{ description: '', qty: 1, unit_price: 0 }];
    rows.forEach(r => addQuoteItemRow(r));
    recalcQuoteTotals();

    document.querySelectorAll('.section').forEach(s => s.classList.remove('active-section'));
    document.getElementById('quoteFormSection').classList.add('active-section');
    window.scrollTo(0, 0);
}

function addQuoteItemRow(data = { description: '', qty: 1, unit_price: 0 }) {
    const body = document.getElementById('quoteItemsBody');
    const row = document.createElement('tr');
    row.innerHTML = `
        <td><input type="text" class="item-desc" value="${esc(data.description)}"></td>
        <td><input type="number" step="0.01" class="item-qty" value="${data.qty}"></td>
        <td><input type="number" step="0.01" class="item-price" value="${data.unit_price}"></td>
        <td class="line-total">0.00</td>
        <td><button type="button" class="btn secondary small remove-row">✕</button></td>
    `;
    body.appendChild(row);
    row.querySelector('.remove-row').addEventListener('click', () => {
        if (document.querySelectorAll('#quoteItemsBody tr').length > 1) { row.remove(); recalcQuoteTotals(); }
    });
    row.querySelectorAll('.item-qty, .item-price').forEach(inp => inp.addEventListener('input', recalcQuoteTotals));
}

function recalcQuoteTotals() {
    let subtotal = 0;
    document.querySelectorAll('#quoteItemsBody tr').forEach(row => {
        const qtyInp = row.querySelector('.item-qty'); if (!qtyInp) return;
        const qty = parseFloat(qtyInp.value) || 0;
        const price = parseFloat(row.querySelector('.item-price').value) || 0;
        const lineTotal = qty * price;
        row.querySelector('.line-total').textContent = lineTotal.toFixed(2);
        subtotal += lineTotal;
    });
    const taxPercent = parseFloat(document.getElementById('quoteTaxPercent').value) || 0;
    const tax = subtotal * (taxPercent / 100);
    document.getElementById('quoteSubtotal').textContent = subtotal.toFixed(2);
    document.getElementById('quoteTax').textContent = tax.toFixed(2);
    document.getElementById('quoteTotal').textContent = (subtotal + tax).toFixed(2);
}

async function loadQuotations(status) {
    document.querySelectorAll('#quoteFilters a').forEach(a => a.classList.toggle('secondary', a.dataset.status !== status));
    const rows = await api('/quotations' + (status ? '?status=' + status : ''));
    const table = document.getElementById('quotationsTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Quote #</th><th>Customer</th><th>Date</th><th>Valid Until</th><th>Total</th><th>Status</th><th></th></tr>' +
            rows.map(q => `<tr><td>${esc(q.quote_no)}</td><td>${esc(q.customer_name)}</td><td>${esc(q.quote_date)}</td><td>${esc(q.valid_until||'')}</td>
                <td>${money(q.total)}</td><td><span class="badge ${q.status}">${q.status}</span></td>
                <td><button class="btn secondary small" data-edit-quote="${q.id}">Edit</button>
                ${q.status !== 'converted' ? `<button class="btn small" data-convert-quote="${q.id}">Convert</button>` : ''}</td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No quotations found.</td></tr>';
    }
}

// ===================== Payments =====================

function wirePayments() {
    document.getElementById('paymentForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        const invoiceId = document.getElementById('paymentInvoice').value;
        if (!invoiceId) { alert('Select an invoice.'); return; }
        try {
            await api('/payments', { method: 'POST', body: JSON.stringify({
                invoice_id: invoiceId, amount: f.amount.value, payment_date: f.payment_date.value,
                method: f.method.value, reference: f.reference.value, notes: f.notes.value,
                bank_account_id: document.getElementById('paymentBankAccount').value,
            })});
            f.reset();
            loadPayments();
        } catch (err) {
            alert('Could not record payment: ' + err.message);
        }
    });

    document.getElementById('paymentsTable').addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-delete-payment]');
        if (btn && confirm('Delete this payment? This will reduce the invoice paid amount.')) {
            await api('/payments/' + btn.dataset.deletePayment, { method: 'DELETE' });
            loadPayments();
        }
    });
}

async function loadPayments() {
    const [invoices, payments] = await Promise.all([
        api('/invoices'),
        api('/payments'),
        ensureBankAccountsLoaded(),
    ]);
    const unpaid = invoices.filter(i => ['unpaid', 'partial', 'overdue'].includes(i.status));
    document.getElementById('paymentInvoice').innerHTML = '<option value="">Select invoice...</option>' +
        unpaid.map(i => `<option value="${i.id}">${esc(i.invoice_no)} — ${esc(i.customer_name)} (Balance: ${money(i.total - i.amount_paid)})</option>`).join('');
    document.getElementById('paymentBankAccount').innerHTML = bankAccountOptions();

    document.querySelector('#paymentForm [name=payment_date]').value = new Date().toISOString().slice(0, 10);

    const table = document.getElementById('paymentsTable');
    if (payments.length) {
        table.innerHTML = '<tr><th>Date</th><th>Invoice #</th><th>Customer</th><th>Amount</th><th>Method</th><th>Reference</th><th></th></tr>' +
            payments.map(p => `<tr><td>${esc(p.payment_date)}</td><td>${esc(p.invoice_no)}</td><td>${esc(p.customer_name)}</td>
                <td>${money(p.amount)}</td><td>${esc(p.method.replace('_',' '))}</td><td>${esc(p.reference)}</td>
                <td><button class="btn danger small" data-delete-payment="${p.id}">Delete</button></td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No payments recorded yet.</td></tr>';
    }
}

// ===================== Expenses =====================

function wireExpenses() {
    document.getElementById('expenseForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
            await api('/expenses', { method: 'POST', body: JSON.stringify({
                category_id: document.getElementById('expenseCategory').value || null,
                expense_date: f.expense_date.value, description: f.description.value, amount: f.amount.value,
                bank_account_id: document.getElementById('expenseBankAccount').value,
            })});
            f.reset();
            loadExpenses();
        } catch (err) {
            alert('Could not add expense: ' + err.message);
        }
    });

    document.getElementById('expensesTable').addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-delete-expense]');
        if (btn && confirm('Delete this expense?')) {
            await api('/expenses/' + btn.dataset.deleteExpense, { method: 'DELETE' });
            loadExpenses();
        }
    });
}

async function loadExpenses() {
    const [{ expenses, categories }] = await Promise.all([api('/expenses'), ensureBankAccountsLoaded()]);
    document.getElementById('expenseCategory').innerHTML = categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    document.getElementById('expenseBankAccount').innerHTML = bankAccountOptions();
    document.querySelector('#expenseForm [name=expense_date]').value = new Date().toISOString().slice(0, 10);

    const table = document.getElementById('expensesTable');
    if (expenses.length) {
        table.innerHTML = '<tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th></th></tr>' +
            expenses.map(ex => `<tr><td>${esc(ex.expense_date)}</td><td>${esc(ex.category_name)}</td><td>${esc(ex.description)}</td>
                <td>${money(ex.amount)}</td><td><button class="btn danger small" data-delete-expense="${ex.id}">Delete</button></td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No expenses recorded yet.</td></tr>';
    }
}

// ===================== Reports =====================

let CURRENT_REPORT = null;
let CURRENT_REPORT_TAB = 'monthly';

function wireReports() {
    document.getElementById('reportMonthForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await viewReport(document.getElementById('reportMonth').value);
    });
    document.getElementById('downloadPdfBtn').addEventListener('click', () => CURRENT_REPORT && downloadReportPdf(CURRENT_REPORT));
    document.getElementById('downloadExcelBtn').addEventListener('click', () => CURRENT_REPORT && downloadReportExcel(CURRENT_REPORT));

    document.getElementById('reportTabs').addEventListener('click', (e) => {
        const link = e.target.closest('[data-report-tab]');
        if (link) { e.preventDefault(); showReportTab(link.dataset.reportTab); }
    });

    document.getElementById('tbForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await viewTrialBalance(document.getElementById('tbAsOf').value);
    });
    document.getElementById('downloadTbPdfBtn').addEventListener('click', () => CURRENT_TB && downloadTrialBalancePdf(CURRENT_TB));
    document.getElementById('downloadTbExcelBtn').addEventListener('click', () => CURRENT_TB && downloadTrialBalanceExcel(CURRENT_TB));

    document.getElementById('plForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await viewProfitLoss(document.getElementById('plFrom').value, document.getElementById('plTo').value);
    });
    document.getElementById('downloadPlPdfBtn').addEventListener('click', () => CURRENT_PL && downloadProfitLossPdf(CURRENT_PL));
    document.getElementById('downloadPlExcelBtn').addEventListener('click', () => CURRENT_PL && downloadProfitLossExcel(CURRENT_PL));

    document.getElementById('bsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await viewBalanceSheet(document.getElementById('bsAsOf').value);
    });
    document.getElementById('downloadBsPdfBtn').addEventListener('click', () => CURRENT_BS && downloadBalanceSheetPdf(CURRENT_BS));
    document.getElementById('downloadBsExcelBtn').addEventListener('click', () => CURRENT_BS && downloadBalanceSheetExcel(CURRENT_BS));
}

function todayStr() {
    return new Date().toISOString().slice(0, 10);
}

function showReportTab(tab) {
    CURRENT_REPORT_TAB = tab;
    ['monthly', 'trial-balance', 'profit-loss', 'balance-sheet'].forEach(t => {
        document.getElementById('reportPane-' + t).style.display = (t === tab) ? 'block' : 'none';
    });
    document.querySelectorAll('#reportTabs a').forEach(a => a.classList.toggle('active', a.dataset.reportTab === tab));
    loadReportsSection();
}

function loadReportsSection() {
    if (CURRENT_REPORT_TAB === 'monthly') {
        const monthInput = document.getElementById('reportMonth');
        if (!monthInput.value) monthInput.value = currentMonthStr();
        viewReport(monthInput.value);
    } else if (CURRENT_REPORT_TAB === 'trial-balance') {
        const asOf = document.getElementById('tbAsOf');
        if (!asOf.value) asOf.value = todayStr();
        viewTrialBalance(asOf.value);
    } else if (CURRENT_REPORT_TAB === 'profit-loss') {
        const from = document.getElementById('plFrom'), to = document.getElementById('plTo');
        if (!from.value) from.value = currentMonthStr() + '-01';
        if (!to.value) to.value = todayStr();
        viewProfitLoss(from.value, to.value);
    } else if (CURRENT_REPORT_TAB === 'balance-sheet') {
        const asOf = document.getElementById('bsAsOf');
        if (!asOf.value) asOf.value = todayStr();
        viewBalanceSheet(asOf.value);
    }
}

// ---- Trial Balance ----

let CURRENT_TB = null;

async function viewTrialBalance(asOf) {
    const data = await api('/reports/trial-balance?as_of=' + asOf);
    CURRENT_TB = data;
    const table = document.getElementById('tbTable');
    table.innerHTML = '<tr><th>Code</th><th>Account</th><th>Type</th><th class="text-right">Debit</th><th class="text-right">Credit</th></tr>' +
        data.accounts.map(a => `<tr><td>${esc(a.code)}</td><td>${esc(a.name)}</td><td>${esc(a.type)}</td>
            <td class="text-right">${money(a.total_debit)}</td><td class="text-right">${money(a.total_credit)}</td></tr>`).join('') +
        `<tr><th>Total</th><th></th><th></th><th class="text-right">${money(data.total_debit_sum)}</th><th class="text-right">${money(data.total_credit_sum)}</th></tr>`;
}

function downloadTrialBalancePdf(data) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const textX = addLetterhead(doc);
    doc.setFontSize(16); doc.text((BRAND.company_name || 'My Accounting') + ' — Trial Balance', textX, 16);
    doc.setFontSize(10); doc.text(`As of ${data.as_of}`, 14, 26);
    doc.autoTable({
        startY: 28,
        head: [['Code', 'Account', 'Type', 'Debit', 'Credit']],
        body: data.accounts.map(a => [a.code, a.name, a.type, money(a.total_debit), money(a.total_credit)]),
        foot: [['', '', 'Total', money(data.total_debit_sum), money(data.total_credit_sum)]],
    });
    doc.save(`TrialBalance_${data.as_of}.pdf`);
}

function downloadTrialBalanceExcel(data) {
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet(data.accounts.map(a => ({
        Code: a.code, Account: a.name, Type: a.type, Debit: a.total_debit, Credit: a.total_credit,
    })));
    XLSX.utils.sheet_add_aoa(sheet, [['', '', 'Total', data.total_debit_sum, data.total_credit_sum]], { origin: -1 });
    XLSX.utils.book_append_sheet(wb, sheet, 'Trial Balance');
    XLSX.writeFile(wb, `TrialBalance_${data.as_of}.xlsx`);
}

// ---- Profit & Loss ----

let CURRENT_PL = null;

async function viewProfitLoss(from, to) {
    const data = await api(`/reports/profit-loss?from=${from}&to=${to}`);
    CURRENT_PL = data;
    document.getElementById('plCards').innerHTML = `
        <div class="card green"><div class="label">Income</div><div class="value">${money(data.income_total)}</div></div>
        <div class="card amber"><div class="label">Expenses</div><div class="value">${money(data.expense_total)}</div></div>
        <div class="card blue"><div class="label">Net Profit</div><div class="value">${money(data.net_profit)}</div></div>
    `;
    const table = document.getElementById('plTable');
    table.innerHTML = '<tr><th>Code</th><th>Account</th><th>Type</th><th class="text-right">Amount</th></tr>' +
        data.accounts.map(a => `<tr><td>${esc(a.code)}</td><td>${esc(a.name)}</td><td>${esc(a.type)}</td><td class="text-right">${money(a.balance)}</td></tr>`).join('');
}

function downloadProfitLossPdf(data) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const textX = addLetterhead(doc);
    doc.setFontSize(16); doc.text((BRAND.company_name || 'My Accounting') + ' — Profit & Loss', textX, 16);
    doc.setFontSize(10); doc.text(`Period: ${data.from} to ${data.to}`, 14, 26);
    doc.autoTable({
        startY: 28,
        head: [['Metric', 'Amount']],
        body: [
            ['Income', money(data.income_total)],
            ['Expenses', money(data.expense_total)],
            ['Net Profit', money(data.net_profit)],
        ],
    });
    let y = doc.lastAutoTable.finalY + 10;
    doc.autoTable({
        startY: y,
        head: [['Code', 'Account', 'Type', 'Amount']],
        body: data.accounts.map(a => [a.code, a.name, a.type, money(a.balance)]),
    });
    doc.save(`ProfitLoss_${data.from}_${data.to}.pdf`);
}

function downloadProfitLossExcel(data) {
    const wb = XLSX.utils.book_new();
    const summarySheet = XLSX.utils.aoa_to_sheet([
        [(BRAND.company_name || 'My Accounting') + ' - Profit & Loss'],
        [`Period: ${data.from} to ${data.to}`],
        [],
        ['Metric', 'Amount (RM)'],
        ['Income', data.income_total],
        ['Expenses', data.expense_total],
        ['Net Profit', data.net_profit],
    ]);
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');
    const detailSheet = XLSX.utils.json_to_sheet(data.accounts.map(a => ({
        Code: a.code, Account: a.name, Type: a.type, Amount: a.balance,
    })));
    XLSX.utils.book_append_sheet(wb, detailSheet, 'Accounts');
    XLSX.writeFile(wb, `ProfitLoss_${data.from}_${data.to}.xlsx`);
}

// ---- Balance Sheet ----

let CURRENT_BS = null;

async function viewBalanceSheet(asOf) {
    const data = await api('/reports/balance-sheet?as_of=' + asOf);
    CURRENT_BS = data;
    document.getElementById('bsCards').innerHTML = `
        <div class="card blue"><div class="label">Total Assets</div><div class="value">${money(data.total_assets)}</div></div>
        <div class="card amber"><div class="label">Total Liabilities</div><div class="value">${money(data.total_liabilities)}</div></div>
        <div class="card green"><div class="label">Total Equity (incl. current earnings)</div><div class="value">${money(data.total_equity)}</div></div>
    `;
    const renderTable = (id, rows) => {
        document.getElementById(id).innerHTML = '<tr><th>Code</th><th>Account</th><th class="text-right">Balance</th></tr>' +
            rows.map(a => `<tr><td>${esc(a.code)}</td><td>${esc(a.name)}</td><td class="text-right">${money(a.balance)}</td></tr>`).join('');
    };
    renderTable('bsAssetsTable', data.assets);
    renderTable('bsLiabilitiesTable', data.liabilities);
    renderTable('bsEquityTable', [...data.equity, { code: '3900+', name: 'Retained Earnings (Current Period)', balance: data.retained_earnings_current }]);
}

function downloadBalanceSheetPdf(data) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const textX = addLetterhead(doc);
    doc.setFontSize(16); doc.text((BRAND.company_name || 'My Accounting') + ' — Balance Sheet', textX, 16);
    doc.setFontSize(10); doc.text(`As of ${data.as_of}`, 14, 26);
    let y = 28;
    doc.setFontSize(12); doc.text('Assets', 14, y); y += 4;
    doc.autoTable({ startY: y, head: [['Code', 'Account', 'Balance']], body: data.assets.map(a => [a.code, a.name, money(a.balance)]) });
    y = doc.lastAutoTable.finalY + 10;
    doc.text('Liabilities', 14, y); y += 4;
    doc.autoTable({ startY: y, head: [['Code', 'Account', 'Balance']], body: data.liabilities.map(a => [a.code, a.name, money(a.balance)]) });
    y = doc.lastAutoTable.finalY + 10;
    doc.text('Equity', 14, y); y += 4;
    doc.autoTable({
        startY: y, head: [['Code', 'Account', 'Balance']],
        body: [...data.equity.map(a => [a.code, a.name, money(a.balance)]), ['', 'Retained Earnings (Current Period)', money(data.retained_earnings_current)]],
    });
    doc.save(`BalanceSheet_${data.as_of}.pdf`);
}

function downloadBalanceSheetExcel(data) {
    const wb = XLSX.utils.book_new();
    const assetsSheet = XLSX.utils.json_to_sheet(data.assets.map(a => ({ Code: a.code, Account: a.name, Balance: a.balance })));
    XLSX.utils.book_append_sheet(wb, assetsSheet, 'Assets');
    const liabSheet = XLSX.utils.json_to_sheet(data.liabilities.map(a => ({ Code: a.code, Account: a.name, Balance: a.balance })));
    XLSX.utils.book_append_sheet(wb, liabSheet, 'Liabilities');
    const equitySheet = XLSX.utils.json_to_sheet([
        ...data.equity.map(a => ({ Code: a.code, Account: a.name, Balance: a.balance })),
        { Code: '', Account: 'Retained Earnings (Current Period)', Balance: data.retained_earnings_current },
    ]);
    XLSX.utils.book_append_sheet(wb, equitySheet, 'Equity');
    XLSX.writeFile(wb, `BalanceSheet_${data.as_of}.xlsx`);
}

async function viewReport(month) {
    const data = await api('/report?month=' + month);
    CURRENT_REPORT = data;
    const label = new Date(month + '-01').toLocaleString('en-US', { month: 'long', year: 'numeric' });
    document.getElementById('reportExportTitle').textContent = 'Export Report — ' + label;
    document.getElementById('reportCards').innerHTML = `
        <div class="card green"><div class="label">Revenue Collected</div><div class="value">${money(data.total_revenue)}</div></div>
        <div class="card amber"><div class="label">Expenses</div><div class="value">${money(data.total_expenses)}</div></div>
        <div class="card blue"><div class="label">Net</div><div class="value">${money(data.net)}</div></div>
        <div class="card"><div class="label">Invoices Issued</div><div class="value">${data.invoices.length}</div></div>
    `;
}

function currentMonthStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function downloadReportPdf(data) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const label = new Date(data.month + '-01').toLocaleString('en-US', { month: 'long', year: 'numeric' });
    const textX = addLetterhead(doc);

    doc.setFontSize(16); doc.text((BRAND.company_name || 'My Accounting') + ' — Monthly Report', textX, 16);
    doc.setFontSize(10); doc.text(`Period: ${label} (${data.start} to ${data.end})`, 14, 26);

    doc.autoTable({
        startY: 28,
        head: [['Metric', 'Amount']],
        body: [
            ['Total Revenue Collected', money(data.total_revenue)],
            ['Total Expenses', money(data.total_expenses)],
            ['Net', money(data.net)],
            ['Total Invoiced (issued this month)', money(data.total_invoiced)],
        ],
    });

    let y = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(12); doc.text('Invoices Issued', 14, y); y += 4;
    doc.autoTable({
        startY: y,
        head: [['Invoice #', 'Customer', 'Date', 'Due', 'Total', 'Paid', 'Status']],
        body: data.invoices.map(i => [i.invoice_no, i.customer_name, i.invoice_date, i.due_date || '', money(i.total), money(i.amount_paid), i.status]),
    });

    y = doc.lastAutoTable.finalY + 10;
    doc.text('Payments Received', 14, y); y += 4;
    doc.autoTable({
        startY: y,
        head: [['Date', 'Invoice #', 'Customer', 'Amount', 'Method', 'Reference']],
        body: data.payments.map(p => [p.payment_date, p.invoice_no, p.customer_name, money(p.amount), p.method.replace('_',' '), p.reference || '']),
    });

    y = doc.lastAutoTable.finalY + 10;
    doc.text('Expenses', 14, y); y += 4;
    doc.autoTable({
        startY: y,
        head: [['Date', 'Category', 'Description', 'Amount']],
        body: data.expenses.map(ex => [ex.expense_date, ex.category_name || '', ex.description || '', money(ex.amount)]),
    });

    doc.save(`Report_${data.month}.pdf`);
}

function downloadReportExcel(data) {
    const wb = XLSX.utils.book_new();

    const summarySheet = XLSX.utils.aoa_to_sheet([
        [(BRAND.company_name || 'My Accounting') + ' - Monthly Report'],
        [`Period: ${data.start} to ${data.end}`],
        [],
        ['Metric', 'Amount (RM)'],
        ['Total Revenue Collected', data.total_revenue],
        ['Total Expenses', data.total_expenses],
        ['Net', data.net],
        ['Total Invoiced', data.total_invoiced],
    ]);
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

    const invSheet = XLSX.utils.json_to_sheet(data.invoices.map(i => ({
        'Invoice #': i.invoice_no, Customer: i.customer_name, Date: i.invoice_date, 'Due Date': i.due_date,
        Total: i.total, Paid: i.amount_paid, Status: i.status,
    })));
    XLSX.utils.book_append_sheet(wb, invSheet, 'Invoices');

    const paySheet = XLSX.utils.json_to_sheet(data.payments.map(p => ({
        Date: p.payment_date, 'Invoice #': p.invoice_no, Customer: p.customer_name,
        Amount: p.amount, Method: p.method.replace('_',' '), Reference: p.reference,
    })));
    XLSX.utils.book_append_sheet(wb, paySheet, 'Payments');

    const expSheet = XLSX.utils.json_to_sheet(data.expenses.map(ex => ({
        Date: ex.expense_date, Category: ex.category_name, Description: ex.description, Amount: ex.amount,
    })));
    XLSX.utils.book_append_sheet(wb, expSheet, 'Expenses');

    XLSX.writeFile(wb, `Report_${data.month}.xlsx`);
}

// ===================== Chart of Accounts =====================

let ACCOUNTS_CACHE = [];

function wireAccounts() {
    document.getElementById('accountForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
            await api('/accounts', { method: 'POST', body: JSON.stringify({
                code: f.code.value, name: f.name.value, type: f.type.value, normal_balance: f.normal_balance.value,
            })});
            f.reset();
            loadAccounts();
        } catch (err) {
            alert('Could not add account: ' + err.message);
        }
    });

    document.getElementById('accountsTable').addEventListener('click', async (e) => {
        const editBtn = e.target.closest('[data-edit-account]');
        const deactivateBtn = e.target.closest('[data-deactivate-account]');
        const deleteBtn = e.target.closest('[data-delete-account]');
        if (editBtn) {
            const acc = ACCOUNTS_CACHE.find(a => a.id == editBtn.dataset.editAccount);
            const newName = prompt('Account name:', acc.name);
            if (newName && newName.trim()) {
                await api('/accounts/' + acc.id, { method: 'PUT', body: JSON.stringify({ name: newName.trim(), active: acc.active }) });
                loadAccounts();
            }
        }
        if (deactivateBtn) {
            const acc = ACCOUNTS_CACHE.find(a => a.id == deactivateBtn.dataset.deactivateAccount);
            await api('/accounts/' + acc.id, { method: 'PUT', body: JSON.stringify({ name: acc.name, active: acc.active ? 0 : 1 }) });
            loadAccounts();
        }
        if (deleteBtn && confirm('Delete this account?')) {
            try {
                await api('/accounts/' + deleteBtn.dataset.deleteAccount, { method: 'DELETE' });
                loadAccounts();
            } catch (err) {
                alert('Could not delete account: ' + err.message);
            }
        }
    });
}

async function loadAccounts() {
    const rows = await api('/accounts');
    ACCOUNTS_CACHE = rows;
    document.getElementById('accountsCount').textContent = `All Accounts (${rows.length})`;
    const table = document.getElementById('accountsTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Code</th><th>Name</th><th>Type</th><th>Normal Balance</th><th>Active</th><th></th></tr>' +
            rows.map(a => `<tr><td>${esc(a.code)}</td><td>${esc(a.name)}</td><td>${esc(a.type)}</td><td>${esc(a.normal_balance)}</td>
                <td>${a.active ? 'Yes' : 'No'}</td>
                <td class="admin-only">
                    <button class="btn secondary small" data-edit-account="${a.id}">Rename</button>
                    ${a.is_system
                        ? `<button class="btn secondary small" data-deactivate-account="${a.id}">${a.active ? 'Deactivate' : 'Activate'}</button>`
                        : `<button class="btn secondary small" data-deactivate-account="${a.id}">${a.active ? 'Deactivate' : 'Activate'}</button>
                           <button class="btn danger small" data-delete-account="${a.id}">Delete</button>`}
                </td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No accounts yet.</td></tr>';
    }
}

async function ensureAccountsLoaded() {
    if (!ACCOUNTS_CACHE.length) ACCOUNTS_CACHE = await api('/accounts');
    return ACCOUNTS_CACHE;
}

function accountOptions(selectedId) {
    return '<option value="">Select account...</option>' + ACCOUNTS_CACHE.map(a =>
        `<option value="${a.id}" ${selectedId == a.id ? 'selected' : ''}>${esc(a.code)} — ${esc(a.name)}</option>`
    ).join('');
}

// ===================== Journal =====================

let JOURNAL_LINE_SEQ = 0;

function wireJournal() {
    document.getElementById('journalFilters').addEventListener('click', (e) => {
        const link = e.target.closest('[data-source-type]');
        if (link) { e.preventDefault(); loadJournal(link.dataset.sourceType); }
    });

    document.getElementById('newJournalBtn').addEventListener('click', async () => {
        await ensureAccountsLoaded();
        openJournalForm();
    });

    document.getElementById('journalTable').addEventListener('click', async (e) => {
        const viewBtn = e.target.closest('[data-view-journal]');
        const deleteBtn = e.target.closest('[data-delete-journal]');
        if (viewBtn) {
            const entry = await api('/journal/' + viewBtn.dataset.viewJournal);
            viewJournalEntry(entry);
        }
        if (deleteBtn && confirm('Delete this journal entry?')) {
            try {
                await api('/journal/' + deleteBtn.dataset.deleteJournal, { method: 'DELETE' });
                loadJournal('');
            } catch (err) {
                alert('Could not delete entry: ' + err.message);
            }
        }
    });

    document.getElementById('journalAddRow').addEventListener('click', () => addJournalLineRow());

    document.getElementById('journalForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const lines = [...document.querySelectorAll('#journalLinesBody tr')].map(row => ({
            account_id: row.querySelector('.line-account').value,
            debit: Number(row.querySelector('.line-debit').value) || 0,
            credit: Number(row.querySelector('.line-credit').value) || 0,
        })).filter(l => l.account_id && (l.debit || l.credit));

        const submitBtn = document.getElementById('journalSubmitBtn');
        submitBtn.disabled = true;
        try {
            await api('/journal', { method: 'POST', body: JSON.stringify({
                entry_date: document.getElementById('journalDate').value,
                memo: document.getElementById('journalMemo').value,
                lines,
            })});
            showSection('journal');
        } catch (err) {
            alert('Could not save entry: ' + err.message);
        } finally {
            submitBtn.disabled = false;
        }
    });
}

async function loadJournal(sourceType) {
    const rows = await api('/journal' + (sourceType ? '?source_type=' + sourceType : ''));
    const table = document.getElementById('journalTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Entry #</th><th>Date</th><th>Memo</th><th>Source</th><th class="text-right">Debit</th><th class="text-right">Credit</th><th></th></tr>' +
            rows.map(je => `<tr><td>${esc(je.entry_no)}</td><td>${esc(je.entry_date)}</td><td>${esc(je.memo)}</td><td>${esc(je.source_type)}</td>
                <td class="text-right">${money(je.total_debit)}</td><td class="text-right">${money(je.total_credit)}</td>
                <td>
                    <button class="btn secondary small" data-view-journal="${je.id}">View</button>
                    ${je.source_type === 'manual' ? `<button class="btn danger small admin-only" data-delete-journal="${je.id}">Delete</button>` : ''}
                </td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No journal entries yet.</td></tr>';
    }
}

function openJournalForm() {
    document.getElementById('journalDate').value = todayStr();
    document.getElementById('journalMemo').value = '';
    document.getElementById('journalLinesBody').innerHTML = '';
    addJournalLineRow();
    addJournalLineRow();
    recalcJournalTotals();

    document.querySelectorAll('.section').forEach(s => s.classList.remove('active-section'));
    document.getElementById('journalFormSection').classList.add('active-section');
    window.scrollTo(0, 0);
}

function addJournalLineRow() {
    const tbody = document.getElementById('journalLinesBody');
    const rowId = 'jline' + (JOURNAL_LINE_SEQ++);
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><select class="line-account">${accountOptions()}</select></td>
        <td><input type="number" step="0.01" class="line-debit" value="0"></td>
        <td><input type="number" step="0.01" class="line-credit" value="0"></td>
        <td><button type="button" class="btn danger small" data-remove-row>&times;</button></td>
    `;
    tr.dataset.rowId = rowId;
    tbody.appendChild(tr);

    tr.querySelector('[data-remove-row]').addEventListener('click', () => {
        if (tbody.children.length > 1) { tr.remove(); recalcJournalTotals(); }
    });
    tr.querySelector('.line-debit').addEventListener('input', () => { tr.querySelector('.line-credit').value = 0; recalcJournalTotals(); });
    tr.querySelector('.line-credit').addEventListener('input', () => { tr.querySelector('.line-debit').value = 0; recalcJournalTotals(); });
}

function recalcJournalTotals() {
    let totalDebit = 0, totalCredit = 0;
    document.querySelectorAll('#journalLinesBody tr').forEach(row => {
        totalDebit += Number(row.querySelector('.line-debit').value) || 0;
        totalCredit += Number(row.querySelector('.line-credit').value) || 0;
    });
    document.getElementById('journalTotalDebit').textContent = totalDebit.toFixed(2);
    document.getElementById('journalTotalCredit').textContent = totalCredit.toFixed(2);
    const balanced = Math.abs(totalDebit - totalCredit) < 0.005 && totalDebit > 0;
    document.getElementById('journalBalanceWarning').style.display = balanced ? 'none' : 'block';
    document.getElementById('journalSubmitBtn').disabled = !balanced;
}

function viewJournalEntry(entry) {
    document.getElementById('journalDetailTitle').textContent = `Journal Entry ${entry.entry_no} — ${entry.entry_date}`;
    const table = document.getElementById('journalDetailTable');
    table.innerHTML = '<tr><th>Account</th><th class="text-right">Debit</th><th class="text-right">Credit</th><th>Description</th></tr>' +
        entry.lines.map(l => `<tr><td>${esc(l.account_code)} — ${esc(l.account_name)}</td>
            <td class="text-right">${l.debit ? money(l.debit) : ''}</td><td class="text-right">${l.credit ? money(l.credit) : ''}</td>
            <td>${esc(l.description || '')}</td></tr>`).join('');

    document.querySelectorAll('.section').forEach(s => s.classList.remove('active-section'));
    document.getElementById('journalDetailSection').classList.add('active-section');
    window.scrollTo(0, 0);
}

// ===================== Suppliers =====================

function wireSuppliers() {
    document.getElementById('supplierForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
            await api('/suppliers', { method: 'POST', body: JSON.stringify({
                name: f.name.value, company: f.company.value, email: f.email.value,
                phone: f.phone.value, address: f.address.value,
            })});
            f.reset();
            loadSuppliers();
        } catch (err) {
            alert('Could not add supplier: ' + err.message);
        }
    });

    document.getElementById('suppliersTable').addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-delete-supplier]');
        if (btn && confirm('Delete this supplier?')) {
            await api('/suppliers?id=' + btn.dataset.deleteSupplier, { method: 'DELETE' });
            loadSuppliers();
        }
    });
}

let SUPPLIERS_CACHE = [];

async function loadSuppliers() {
    const rows = await api('/suppliers');
    SUPPLIERS_CACHE = rows;
    document.getElementById('suppliersCount').textContent = `All Suppliers (${rows.length})`;
    const table = document.getElementById('suppliersTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Name</th><th>Company</th><th>Email</th><th>Phone</th><th></th></tr>' +
            rows.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.company)}</td><td>${esc(s.email)}</td><td>${esc(s.phone)}</td>
                <td><button class="btn danger small" data-delete-supplier="${s.id}">Delete</button></td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No suppliers yet.</td></tr>';
    }
}

async function ensureSuppliersLoaded() {
    if (!SUPPLIERS_CACHE.length) SUPPLIERS_CACHE = await api('/suppliers');
    return SUPPLIERS_CACHE;
}

function supplierOptions(selectedId) {
    return '<option value="">Select supplier...</option>' + SUPPLIERS_CACHE.map(s =>
        `<option value="${s.id}" ${selectedId == s.id ? 'selected' : ''}>${esc(s.name)}${s.company ? ' (' + esc(s.company) + ')' : ''}</option>`
    ).join('');
}

// ===================== Purchase Orders =====================

function wirePurchaseOrders() {
    document.getElementById('poFilters').addEventListener('click', (e) => {
        const link = e.target.closest('[data-status]');
        if (link) { e.preventDefault(); loadPurchaseOrders(link.dataset.status); }
    });

    document.getElementById('newPOBtn').addEventListener('click', async () => {
        await Promise.all([ensureSuppliersLoaded(), ensureAccountsLoaded()]);
        openPOForm(null);
    });

    document.getElementById('poTable').addEventListener('click', async (e) => {
        const editBtn = e.target.closest('[data-edit-po]');
        const convertBtn = e.target.closest('[data-convert-po]');
        if (editBtn) {
            await Promise.all([ensureSuppliersLoaded(), ensureAccountsLoaded()]);
            const po = await api('/purchase-orders/' + editBtn.dataset.editPo);
            openPOForm(po);
        }
        if (convertBtn && confirm('Convert this purchase order to a bill?')) {
            try {
                const res = await api('/purchase-orders/' + convertBtn.dataset.convertPo + '/convert', { method: 'POST' });
                await Promise.all([ensureSuppliersLoaded(), ensureAccountsLoaded()]);
                const bill = await api('/bills/' + res.bill_id);
                openBillForm(bill);
            } catch (err) {
                alert('Could not convert purchase order: ' + err.message);
            }
        }
    });

    document.getElementById('poAddRow').addEventListener('click', () => addPOItemRow());
    document.getElementById('poTaxPercent').addEventListener('input', recalcPOTotals);

    document.getElementById('poForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('poEditId').value;
        const supplierId = document.getElementById('poSupplier').value;
        if (!supplierId) { alert('Please select a supplier.'); return; }
        const items = [...document.querySelectorAll('#poItemsBody tr')].map(row => ({
            description: row.querySelector('.item-desc').value,
            account_id: row.querySelector('.item-account').value,
            qty: row.querySelector('.item-qty').value,
            unit_price: row.querySelector('.item-price').value,
        }));
        const payload = {
            supplier_id: supplierId,
            po_date: document.getElementById('poDate').value,
            valid_until: document.getElementById('poValidUntil').value || null,
            tax_percent: document.getElementById('poTaxPercent').value,
            notes: document.getElementById('poNotes').value,
            items,
        };
        const submitBtn = e.target.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
            if (id) {
                await api('/purchase-orders/' + id, { method: 'PUT', body: JSON.stringify(payload) });
            } else {
                await api('/purchase-orders', { method: 'POST', body: JSON.stringify(payload) });
            }
            showSection('purchaseOrders');
        } catch (err) {
            alert('Could not save purchase order: ' + err.message);
        } finally {
            submitBtn.disabled = false;
        }
    });
}

function openPOForm(po) {
    document.getElementById('poFormTitle').textContent = po ? 'Edit Purchase Order ' + po.po_no : 'New Purchase Order';
    document.getElementById('poEditId').value = po ? po.id : '';
    document.getElementById('poSupplier').innerHTML = supplierOptions(po ? po.supplier_id : null);
    document.getElementById('poTaxPercent').value = po ? po.tax_percent : 0;
    document.getElementById('poDate').value = po ? po.po_date : new Date().toISOString().slice(0, 10);
    document.getElementById('poValidUntil').value = po ? (po.valid_until || '') : new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    document.getElementById('poNotes').value = po ? (po.notes || '') : '';

    const body = document.getElementById('poItemsBody');
    body.innerHTML = '';
    const rows = (po && po.items && po.items.length) ? po.items : [{ description: '', account_id: '', qty: 1, unit_price: 0 }];
    rows.forEach(r => addPOItemRow(r));
    recalcPOTotals();

    document.querySelectorAll('.section').forEach(s => s.classList.remove('active-section'));
    document.getElementById('poFormSection').classList.add('active-section');
    window.scrollTo(0, 0);
}

function addPOItemRow(data = { description: '', account_id: '', qty: 1, unit_price: 0 }) {
    const body = document.getElementById('poItemsBody');
    const row = document.createElement('tr');
    row.innerHTML = `
        <td><input type="text" class="item-desc" value="${esc(data.description)}"></td>
        <td><select class="item-account">${accountOptions(data.account_id)}</select></td>
        <td><input type="number" step="0.01" class="item-qty" value="${data.qty}"></td>
        <td><input type="number" step="0.01" class="item-price" value="${data.unit_price}"></td>
        <td class="line-total">0.00</td>
        <td><button type="button" class="btn secondary small remove-row">✕</button></td>
    `;
    body.appendChild(row);
    row.querySelector('.remove-row').addEventListener('click', () => {
        if (document.querySelectorAll('#poItemsBody tr').length > 1) { row.remove(); recalcPOTotals(); }
    });
    row.querySelectorAll('.item-qty, .item-price').forEach(inp => inp.addEventListener('input', recalcPOTotals));
}

function recalcPOTotals() {
    let subtotal = 0;
    document.querySelectorAll('#poItemsBody tr').forEach(row => {
        const qtyInp = row.querySelector('.item-qty'); if (!qtyInp) return;
        const qty = parseFloat(qtyInp.value) || 0;
        const price = parseFloat(row.querySelector('.item-price').value) || 0;
        const lineTotal = qty * price;
        row.querySelector('.line-total').textContent = lineTotal.toFixed(2);
        subtotal += lineTotal;
    });
    const taxPercent = parseFloat(document.getElementById('poTaxPercent').value) || 0;
    const tax = subtotal * (taxPercent / 100);
    document.getElementById('poSubtotal').textContent = subtotal.toFixed(2);
    document.getElementById('poTax').textContent = tax.toFixed(2);
    document.getElementById('poTotal').textContent = (subtotal + tax).toFixed(2);
}

async function loadPurchaseOrders(status) {
    document.querySelectorAll('#poFilters a').forEach(a => a.classList.toggle('secondary', a.dataset.status !== status));
    const rows = await api('/purchase-orders' + (status ? '?status=' + status : ''));
    const table = document.getElementById('poTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>PO #</th><th>Supplier</th><th>Date</th><th>Valid Until</th><th>Total</th><th>Status</th><th></th></tr>' +
            rows.map(po => `<tr><td>${esc(po.po_no)}</td><td>${esc(po.supplier_name)}</td><td>${esc(po.po_date)}</td><td>${esc(po.valid_until||'')}</td>
                <td>${money(po.total)}</td><td><span class="badge ${po.status}">${po.status}</span></td>
                <td><button class="btn secondary small" data-edit-po="${po.id}">Edit</button>
                ${po.status !== 'converted' ? `<button class="btn small" data-convert-po="${po.id}">Convert</button>` : ''}</td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No purchase orders found.</td></tr>';
    }
}

// ===================== Bills =====================

function wireBills() {
    document.getElementById('billFilters').addEventListener('click', (e) => {
        const link = e.target.closest('[data-status]');
        if (link) { e.preventDefault(); loadBills(link.dataset.status); }
    });

    document.getElementById('newBillBtn').addEventListener('click', async () => {
        await Promise.all([ensureSuppliersLoaded(), ensureAccountsLoaded()]);
        openBillForm(null);
    });

    document.getElementById('billsTable').addEventListener('click', async (e) => {
        const editBtn = e.target.closest('[data-edit-bill]');
        if (editBtn) {
            await Promise.all([ensureSuppliersLoaded(), ensureAccountsLoaded()]);
            const bill = await api('/bills/' + editBtn.dataset.editBill);
            openBillForm(bill);
        }
    });

    document.getElementById('billAddRow').addEventListener('click', () => addBillItemRow());
    document.getElementById('billTaxPercent').addEventListener('input', recalcBillTotals);

    document.getElementById('billForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('billEditId').value;
        const supplierId = document.getElementById('billSupplier').value;
        if (!supplierId) { alert('Please select a supplier.'); return; }
        const items = [...document.querySelectorAll('#billItemsBody tr')].map(row => ({
            description: row.querySelector('.item-desc').value,
            account_id: row.querySelector('.item-account').value,
            qty: row.querySelector('.item-qty').value,
            unit_price: row.querySelector('.item-price').value,
        }));
        const payload = {
            supplier_id: supplierId,
            bill_date: document.getElementById('billDate').value,
            due_date: document.getElementById('billDueDate').value || null,
            tax_percent: document.getElementById('billTaxPercent').value,
            notes: document.getElementById('billNotes').value,
            items,
        };
        const submitBtn = e.target.querySelector('button[type=submit]');
        submitBtn.disabled = true;
        try {
            if (id) {
                await api('/bills/' + id, { method: 'PUT', body: JSON.stringify(payload) });
            } else {
                await api('/bills', { method: 'POST', body: JSON.stringify(payload) });
            }
            showSection('bills');
        } catch (err) {
            alert('Could not save bill: ' + err.message);
        } finally {
            submitBtn.disabled = false;
        }
    });
}

function openBillForm(bill) {
    document.getElementById('billFormTitle').textContent = bill ? 'Edit Bill ' + bill.bill_no : 'New Bill';
    document.getElementById('billEditId').value = bill ? bill.id : '';
    document.getElementById('billSupplier').innerHTML = supplierOptions(bill ? bill.supplier_id : null);
    document.getElementById('billTaxPercent').value = bill ? bill.tax_percent : 0;
    document.getElementById('billDate').value = bill ? bill.bill_date : new Date().toISOString().slice(0, 10);
    document.getElementById('billDueDate').value = bill ? (bill.due_date || '') : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    document.getElementById('billNotes').value = bill ? (bill.notes || '') : '';

    const body = document.getElementById('billItemsBody');
    body.innerHTML = '';
    const rows = (bill && bill.items && bill.items.length) ? bill.items : [{ description: '', account_id: '', qty: 1, unit_price: 0 }];
    rows.forEach(r => addBillItemRow(r));
    recalcBillTotals();

    document.querySelectorAll('.section').forEach(s => s.classList.remove('active-section'));
    document.getElementById('billFormSection').classList.add('active-section');
    window.scrollTo(0, 0);
}

function addBillItemRow(data = { description: '', account_id: '', qty: 1, unit_price: 0 }) {
    const body = document.getElementById('billItemsBody');
    const row = document.createElement('tr');
    row.innerHTML = `
        <td><input type="text" class="item-desc" value="${esc(data.description)}"></td>
        <td><select class="item-account">${accountOptions(data.account_id)}</select></td>
        <td><input type="number" step="0.01" class="item-qty" value="${data.qty}"></td>
        <td><input type="number" step="0.01" class="item-price" value="${data.unit_price}"></td>
        <td class="line-total">0.00</td>
        <td><button type="button" class="btn secondary small remove-row">✕</button></td>
    `;
    body.appendChild(row);
    row.querySelector('.remove-row').addEventListener('click', () => {
        if (document.querySelectorAll('#billItemsBody tr').length > 1) { row.remove(); recalcBillTotals(); }
    });
    row.querySelectorAll('.item-qty, .item-price').forEach(inp => inp.addEventListener('input', recalcBillTotals));
}

function recalcBillTotals() {
    let subtotal = 0;
    document.querySelectorAll('#billItemsBody tr').forEach(row => {
        const qtyInp = row.querySelector('.item-qty'); if (!qtyInp) return;
        const qty = parseFloat(qtyInp.value) || 0;
        const price = parseFloat(row.querySelector('.item-price').value) || 0;
        const lineTotal = qty * price;
        row.querySelector('.line-total').textContent = lineTotal.toFixed(2);
        subtotal += lineTotal;
    });
    const taxPercent = parseFloat(document.getElementById('billTaxPercent').value) || 0;
    const tax = subtotal * (taxPercent / 100);
    document.getElementById('billSubtotal').textContent = subtotal.toFixed(2);
    document.getElementById('billTax').textContent = tax.toFixed(2);
    document.getElementById('billTotal').textContent = (subtotal + tax).toFixed(2);
}

async function loadBills(status) {
    document.querySelectorAll('#billFilters a').forEach(a => a.classList.toggle('secondary', a.dataset.status !== status));
    const rows = await api('/bills' + (status ? '?status=' + status : ''));
    const table = document.getElementById('billsTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Bill #</th><th>Supplier</th><th>Date</th><th>Due</th><th>Total</th><th>Paid</th><th>Status</th><th></th></tr>' +
            rows.map(b => `<tr><td>${esc(b.bill_no)}</td><td>${esc(b.supplier_name)}</td><td>${esc(b.bill_date)}</td><td>${esc(b.due_date||'')}</td>
                <td>${money(b.total)}</td><td>${money(b.amount_paid)}</td><td><span class="badge ${b.status}">${b.status}</span></td>
                <td><button class="btn secondary small" data-edit-bill="${b.id}">Edit</button></td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No bills found.</td></tr>';
    }
}

// ===================== Bill Payments =====================

function wireBillPayments() {
    document.getElementById('billPaymentForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        const billId = document.getElementById('billPaymentBill').value;
        if (!billId) { alert('Select a bill.'); return; }
        try {
            await api('/bill-payments', { method: 'POST', body: JSON.stringify({
                bill_id: billId, amount: f.amount.value, payment_date: f.payment_date.value,
                method: f.method.value, reference: f.reference.value, notes: f.notes.value,
                bank_account_id: document.getElementById('billPaymentBankAccount').value,
            })});
            f.reset();
            loadBillPayments();
        } catch (err) {
            alert('Could not record payment: ' + err.message);
        }
    });

    document.getElementById('billPaymentsTable').addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-delete-bill-payment]');
        if (btn && confirm('Delete this payment? This will reduce the bill paid amount.')) {
            await api('/bill-payments/' + btn.dataset.deleteBillPayment, { method: 'DELETE' });
            loadBillPayments();
        }
    });
}

async function loadBillPayments() {
    const [bills, payments] = await Promise.all([
        api('/bills'),
        api('/bill-payments'),
        ensureBankAccountsLoaded(),
    ]);
    const unpaid = bills.filter(b => ['unpaid', 'partial', 'overdue'].includes(b.status));
    document.getElementById('billPaymentBill').innerHTML = '<option value="">Select bill...</option>' +
        unpaid.map(b => `<option value="${b.id}">${esc(b.bill_no)} — ${esc(b.supplier_name)} (Balance: ${money(b.total - b.amount_paid)})</option>`).join('');
    document.getElementById('billPaymentBankAccount').innerHTML = bankAccountOptions();

    document.querySelector('#billPaymentForm [name=payment_date]').value = new Date().toISOString().slice(0, 10);

    const table = document.getElementById('billPaymentsTable');
    if (payments.length) {
        table.innerHTML = '<tr><th>Date</th><th>Bill #</th><th>Supplier</th><th>Amount</th><th>Method</th><th>Reference</th><th></th></tr>' +
            payments.map(p => `<tr><td>${esc(p.payment_date)}</td><td>${esc(p.bill_no)}</td><td>${esc(p.supplier_name)}</td>
                <td>${money(p.amount)}</td><td>${esc(p.method.replace('_',' '))}</td><td>${esc(p.reference)}</td>
                <td><button class="btn danger small" data-delete-bill-payment="${p.id}">Delete</button></td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No bill payments recorded yet.</td></tr>';
    }
}

// ===================== Bank Accounts =====================

let BANK_ACCOUNTS_CACHE = [];
let CURRENT_BANK_ACCOUNT_ID = null;

function wireBankAccounts() {
    document.getElementById('bankAccountForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
            await api('/bank-accounts', { method: 'POST', body: JSON.stringify({
                name: f.name.value, bank_name: f.bank_name.value,
                account_number: f.account_number.value, opening_balance: f.opening_balance.value,
            })});
            f.reset();
            loadBankAccounts();
        } catch (err) {
            alert('Could not add bank account: ' + err.message);
        }
    });

    document.getElementById('bankAccountsTable').addEventListener('click', async (e) => {
        const viewBtn = e.target.closest('[data-view-bank]');
        const renameBtn = e.target.closest('[data-rename-bank]');
        const deleteBtn = e.target.closest('[data-delete-bank]');
        if (viewBtn) {
            await openBankRegister(viewBtn.dataset.viewBank);
        }
        if (renameBtn) {
            const ba = BANK_ACCOUNTS_CACHE.find(b => b.id == renameBtn.dataset.renameBank);
            const newName = prompt('Bank account name:', ba.name);
            if (newName && newName.trim()) {
                await api('/bank-accounts/' + ba.id, { method: 'PUT', body: JSON.stringify({
                    name: newName.trim(), account_number: ba.account_number, bank_name: ba.bank_name,
                })});
                loadBankAccounts();
            }
        }
        if (deleteBtn && confirm('Delete this bank account?')) {
            try {
                await api('/bank-accounts/' + deleteBtn.dataset.deleteBank, { method: 'DELETE' });
                loadBankAccounts();
            } catch (err) {
                alert('Could not delete bank account: ' + err.message);
            }
        }
    });

    document.getElementById('bankTxnType').addEventListener('change', recalcBankTxnVisibility);

    document.getElementById('bankTxnForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const bankAccountId = document.getElementById('bankTxnAccountId').value;
        const ba = BANK_ACCOUNTS_CACHE.find(b => b.id == bankAccountId);
        const type = document.getElementById('bankTxnType').value;
        const amount = Number(document.getElementById('bankTxnAmount').value) || 0;
        if (!amount) { alert('Enter an amount.'); return; }

        let lines;
        if (type === 'deposit') {
            const otherId = document.getElementById('bankTxnOtherAccount').value;
            if (!otherId) { alert('Select an account.'); return; }
            lines = [{ account_id: ba.account_id, debit: amount, credit: 0 }, { account_id: otherId, debit: 0, credit: amount }];
        } else if (type === 'withdrawal') {
            const otherId = document.getElementById('bankTxnOtherAccount').value;
            if (!otherId) { alert('Select an account.'); return; }
            lines = [{ account_id: otherId, debit: amount, credit: 0 }, { account_id: ba.account_id, debit: 0, credit: amount }];
        } else {
            const toBankId = document.getElementById('bankTxnToBank').value;
            if (!toBankId) { alert('Select a destination bank account.'); return; }
            const toBa = BANK_ACCOUNTS_CACHE.find(b => b.id == toBankId);
            lines = [{ account_id: toBa.account_id, debit: amount, credit: 0 }, { account_id: ba.account_id, debit: 0, credit: amount }];
        }

        try {
            await api('/journal', { method: 'POST', body: JSON.stringify({
                entry_date: document.getElementById('bankTxnDate').value,
                memo: document.getElementById('bankTxnMemo').value || (type[0].toUpperCase() + type.slice(1)),
                lines,
            })});
            document.getElementById('bankTxnAmount').value = '';
            document.getElementById('bankTxnMemo').value = '';
            await openBankRegister(bankAccountId);
        } catch (err) {
            alert('Could not save transaction: ' + err.message);
        }
    });

    document.getElementById('bankReconcileBtn').addEventListener('click', async () => {
        const fileInput = document.getElementById('bankReconcileFile');
        if (!fileInput.files.length) { alert('Choose a CSV file first.'); return; }
        const text = await fileInput.files[0].text();
        const wb = XLSX.read(text, { type: 'string' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet);
        const statementLines = rows.map(r => {
            const lower = {};
            Object.keys(r).forEach(k => { lower[k.toLowerCase().trim()] = r[k]; });
            return { date: String(lower.date || '').trim(), description: lower.description || '', amount: Number(lower.amount) || 0 };
        }).filter(l => l.date && l.amount);

        try {
            const res = await api('/bank-accounts/' + CURRENT_BANK_ACCOUNT_ID + '/reconcile', {
                method: 'POST', body: JSON.stringify({ statement_lines: statementLines }),
            });
            document.getElementById('bankReconcileResults').innerHTML = `
                <p><strong>${res.matched.length}</strong> matched, <strong>${res.unmatched_statement_lines.length}</strong> unmatched from CSV,
                <strong>${res.still_unreconciled.length}</strong> still unreconciled in the register.</p>
            `;
            await openBankRegister(CURRENT_BANK_ACCOUNT_ID);
        } catch (err) {
            alert('Could not reconcile: ' + err.message);
        }
    });

    document.getElementById('bankRegisterTable').addEventListener('click', async (e) => {
        const toggleBtn = e.target.closest('[data-toggle-reconcile]');
        if (toggleBtn) {
            await api('/journal-lines/' + toggleBtn.dataset.toggleReconcile + '/reconcile', { method: 'POST' });
            await openBankRegister(CURRENT_BANK_ACCOUNT_ID);
        }
    });
}

function recalcBankTxnVisibility() {
    const type = document.getElementById('bankTxnType').value;
    document.getElementById('bankTxnOtherAccountWrap').style.display = (type === 'transfer') ? 'none' : 'block';
    document.getElementById('bankTxnToBankWrap').style.display = (type === 'transfer') ? 'block' : 'none';
}

async function loadBankAccounts() {
    const rows = await api('/bank-accounts');
    BANK_ACCOUNTS_CACHE = rows;
    document.getElementById('bankAccountsCount').textContent = `All Bank Accounts (${rows.length})`;
    const table = document.getElementById('bankAccountsTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Name</th><th>Bank</th><th>Account #</th><th>Code</th><th class="text-right">Balance</th><th></th></tr>' +
            rows.map(b => `<tr><td>${esc(b.name)}</td><td>${esc(b.bank_name)}</td><td>${esc(b.account_number)}</td><td>${esc(b.code)}</td>
                <td class="text-right">${money(b.balance)}</td>
                <td>
                    <button class="btn secondary small" data-view-bank="${b.id}">Register</button>
                    <span class="admin-only">
                        <button class="btn secondary small" data-rename-bank="${b.id}">Rename</button>
                        <button class="btn danger small" data-delete-bank="${b.id}">Delete</button>
                    </span>
                </td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No bank accounts yet.</td></tr>';
    }
}

async function ensureBankAccountsLoaded() {
    if (!BANK_ACCOUNTS_CACHE.length) BANK_ACCOUNTS_CACHE = await api('/bank-accounts');
    return BANK_ACCOUNTS_CACHE;
}

function bankAccountOptions(selectedId, excludeId) {
    return '<option value="">Select bank account...</option>' + BANK_ACCOUNTS_CACHE
        .filter(b => b.id != excludeId)
        .map(b => `<option value="${b.id}" ${selectedId == b.id ? 'selected' : ''}>${esc(b.name)}${b.bank_name ? ' (' + esc(b.bank_name) + ')' : ''}</option>`)
        .join('');
}

async function openBankRegister(bankAccountId) {
    await ensureAccountsLoaded();
    const data = await api('/bank-accounts/' + bankAccountId + '/register');
    CURRENT_BANK_ACCOUNT_ID = bankAccountId;

    document.getElementById('bankRegisterTitle').textContent = data.bank_account.name + ' — ' + data.bank_account.code;
    document.getElementById('bankTxnAccountId').value = bankAccountId;
    document.getElementById('bankTxnDate').value = todayStr();
    document.getElementById('bankTxnType').value = 'deposit';
    document.getElementById('bankTxnOtherAccount').innerHTML = accountOptions();
    document.getElementById('bankTxnToBank').innerHTML = bankAccountOptions(null, bankAccountId);
    recalcBankTxnVisibility();
    document.getElementById('bankReconcileFile').value = '';
    document.getElementById('bankReconcileResults').innerHTML = '';

    const table = document.getElementById('bankRegisterTable');
    if (data.lines.length) {
        table.innerHTML = '<tr><th>Date</th><th>Entry #</th><th>Memo</th><th class="text-right">Debit</th><th class="text-right">Credit</th><th class="text-right">Balance</th><th>Reconciled</th></tr>' +
            data.lines.map(l => `<tr><td>${esc(l.entry_date)}</td><td>${esc(l.entry_no)}</td><td>${esc(l.memo)}</td>
                <td class="text-right">${l.debit ? money(l.debit) : ''}</td><td class="text-right">${l.credit ? money(l.credit) : ''}</td>
                <td class="text-right">${money(l.running_balance)}</td>
                <td><button class="btn secondary small" data-toggle-reconcile="${l.id}">${l.reconciled ? 'Yes' : 'No'}</button></td></tr>`).join('') +
            `<tr><th colspan="5" class="text-right">Closing Balance</th><th class="text-right">${money(data.closing_balance)}</th><th></th></tr>`;
    } else {
        table.innerHTML = '<tr><td class="empty-state">No transactions yet.</td></tr>';
    }

    document.querySelectorAll('.section').forEach(s => s.classList.remove('active-section'));
    document.getElementById('bankRegisterSection').classList.add('active-section');
    window.scrollTo(0, 0);
}

// ===================== Employees =====================

function wireEmployees() {
    document.getElementById('employeeForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
            await api('/employees', { method: 'POST', body: JSON.stringify({
                employee_no: f.employee_no.value, name: f.name.value, ic_no: f.ic_no.value,
                position: f.position.value, department: f.department.value, email: f.email.value,
                phone: f.phone.value, join_date: f.join_date.value || null, basic_salary: f.basic_salary.value,
                bank_name: f.bank_name.value, bank_account: f.bank_account.value,
            })});
            f.reset();
            loadEmployees();
        } catch (err) {
            alert('Could not add employee: ' + err.message);
        }
    });

    document.getElementById('employeesTable').addEventListener('click', async (e) => {
        const resignBtn = e.target.closest('[data-resign-employee]');
        const deleteBtn = e.target.closest('[data-delete-employee]');
        if (resignBtn && confirm('Mark this employee as resigned?')) {
            await api('/employees/' + resignBtn.dataset.resignEmployee, { method: 'PUT', body: JSON.stringify({ status: 'resigned' }) });
            loadEmployees();
        }
        if (deleteBtn && confirm('Delete this employee record?')) {
            await api('/employees/' + deleteBtn.dataset.deleteEmployee, { method: 'DELETE' });
            loadEmployees();
        }
    });
}

let EMPLOYEES_CACHE = [];

async function loadEmployees() {
    const rows = await api('/employees');
    EMPLOYEES_CACHE = rows;
    document.getElementById('employeesCount').textContent = `All Employees (${rows.length})`;
    const table = document.getElementById('employeesTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Emp #</th><th>Name</th><th>Position</th><th>Department</th><th>Basic Salary</th><th>Status</th><th></th></tr>' +
            rows.map(emp => `<tr><td>${esc(emp.employee_no)}</td><td>${esc(emp.name)}</td><td>${esc(emp.position)}</td><td>${esc(emp.department)}</td>
                <td>${money(emp.basic_salary)}</td><td><span class="badge ${emp.status === 'active' ? 'paid' : 'overdue'}">${emp.status}</span></td>
                <td>${emp.status === 'active' ? `<button class="btn secondary small" data-resign-employee="${emp.id}">Mark Resigned</button>` : ''}
                <button class="btn danger small" data-delete-employee="${emp.id}">Delete</button></td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No employees added yet.</td></tr>';
    }
}

async function ensureEmployeesLoaded() {
    if (!EMPLOYEES_CACHE.length) EMPLOYEES_CACHE = await api('/employees');
    return EMPLOYEES_CACHE;
}

// ===================== Leave =====================

function wireLeave() {
    document.getElementById('leaveFilters').addEventListener('click', (e) => {
        const link = e.target.closest('[data-status]');
        if (link) { e.preventDefault(); loadLeave(link.dataset.status); }
    });

    document.getElementById('leaveForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        const empId = document.getElementById('leaveEmployee').value;
        if (!empId) { alert('Select an employee.'); return; }
        try {
            await api('/leave', { method: 'POST', body: JSON.stringify({
                employee_id: empId, leave_type: f.leave_type.value,
                start_date: f.start_date.value, end_date: f.end_date.value, reason: f.reason.value,
            })});
            f.reset();
            loadLeave('');
        } catch (err) {
            alert('Could not submit leave request: ' + err.message);
        }
    });

    document.getElementById('leaveTable').addEventListener('click', async (e) => {
        const approveBtn = e.target.closest('[data-approve-leave]');
        const rejectBtn = e.target.closest('[data-reject-leave]');
        const deleteBtn = e.target.closest('[data-delete-leave]');
        if (approveBtn) { await api('/leave/' + approveBtn.dataset.approveLeave, { method: 'PUT', body: JSON.stringify({ status: 'approved' }) }); loadLeave(''); }
        if (rejectBtn) { await api('/leave/' + rejectBtn.dataset.rejectLeave, { method: 'PUT', body: JSON.stringify({ status: 'rejected' }) }); loadLeave(''); }
        if (deleteBtn && confirm('Delete this leave request?')) { await api('/leave/' + deleteBtn.dataset.deleteLeave, { method: 'DELETE' }); loadLeave(''); }
    });
}

async function loadLeave(status) {
    await ensureEmployeesLoaded();
    document.getElementById('leaveEmployee').innerHTML = '<option value="">Select employee...</option>' +
        EMPLOYEES_CACHE.filter(e => e.status === 'active').map(e => `<option value="${e.id}">${esc(e.name)} (${esc(e.employee_no)})</option>`).join('');

    document.querySelectorAll('#leaveFilters a').forEach(a => a.classList.toggle('secondary', a.dataset.status !== status));
    const rows = await api('/leave' + (status ? '?status=' + status : ''));
    const table = document.getElementById('leaveTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Employee</th><th>Type</th><th>Start</th><th>End</th><th>Days</th><th>Status</th><th></th></tr>' +
            rows.map(l => `<tr><td>${esc(l.employee_name)}</td><td>${l.leave_type.charAt(0).toUpperCase() + l.leave_type.slice(1)}</td>
                <td>${esc(l.start_date)}</td><td>${esc(l.end_date)}</td><td>${l.days}</td>
                <td><span class="badge ${l.status === 'approved' ? 'paid' : (l.status === 'rejected' ? 'overdue' : 'draft')}">${l.status}</span></td>
                <td>${l.status === 'pending' ? `<button class="btn small" data-approve-leave="${l.id}">Approve</button> <button class="btn secondary small" data-reject-leave="${l.id}">Reject</button>` : ''}
                <button class="btn danger small" data-delete-leave="${l.id}">Delete</button></td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No leave requests found.</td></tr>';
    }
}

// ===================== Payroll =====================

function wirePayroll() {
    document.getElementById('payrollGenerateForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const month = document.getElementById('payrollMonth').value;
        try {
            await api('/payroll', { method: 'POST', body: JSON.stringify({ run_month: month }) });
            loadPayrollMonth(month);
        } catch (err) {
            alert('Could not generate payroll run: ' + err.message);
        }
    });
}

function loadPayrollInit() {
    const monthInput = document.getElementById('payrollMonth');
    if (!monthInput.value) monthInput.value = currentMonthStr();
    loadPayrollMonth(monthInput.value);
    loadPayrollRuns();
}

async function loadPayrollRuns() {
    const runs = await api('/payroll');
    const table = document.getElementById('payrollRunsTable');
    if (runs.length) {
        table.innerHTML = '<tr><th>Month</th><th>Generated</th><th></th></tr>' +
            runs.map(r => `<tr><td>${new Date(r.run_month + '-01').toLocaleString('en-US',{month:'long',year:'numeric'})}</td>
                <td>${esc(r.generated_at)}</td><td><button class="btn secondary small" data-view-run="${r.run_month}">View</button></td></tr>`).join('');
        table.querySelectorAll('[data-view-run]').forEach(btn => btn.addEventListener('click', () => {
            document.getElementById('payrollMonth').value = btn.dataset.viewRun;
            loadPayrollMonth(btn.dataset.viewRun);
        }));
    } else {
        table.innerHTML = '<tr><td class="empty-state">No payroll runs yet.</td></tr>';
    }
}

async function loadPayrollMonth(month) {
    const { run, items } = await api('/payroll/' + month);
    const label = new Date(month + '-01').toLocaleString('en-US', { month: 'long', year: 'numeric' });
    document.getElementById('payrollRunTitle').textContent = 'Payroll — ' + label;

    if (!run) {
        document.getElementById('payrollCards').innerHTML = '';
        document.getElementById('payrollTable').innerHTML = `<tr><td class="empty-state">No payroll run exists for ${label} yet. Generate one above.</td></tr>`;
        return;
    }

    const totals = items.reduce((t, it) => {
        t.gross += it.basic_salary + it.allowances + it.overtime;
        t.epf += it.epf_employee + it.epf_employer;
        t.socsoEis += it.socso_employee + it.socso_employer + it.eis_employee + it.eis_employer;
        t.net += it.net_pay;
        return t;
    }, { gross: 0, epf: 0, socsoEis: 0, net: 0 });

    document.getElementById('payrollCards').innerHTML = `
        <div class="card"><div class="label">Gross Pay</div><div class="value">${money(totals.gross)}</div></div>
        <div class="card amber"><div class="label">EPF (Employee + Employer)</div><div class="value">${money(totals.epf)}</div></div>
        <div class="card amber"><div class="label">SOCSO + EIS (Both)</div><div class="value">${money(totals.socsoEis)}</div></div>
        <div class="card green"><div class="label">Total Net Pay</div><div class="value">${money(totals.net)}</div></div>
    `;

    const table = document.getElementById('payrollTable');
    if (items.length) {
        table.innerHTML = '<tr><th>Employee</th><th class="text-right">Basic</th><th class="text-right">Allowances</th><th class="text-right">OT</th>' +
            '<th class="text-right">EPF (Emp)</th><th class="text-right">SOCSO (Emp)</th><th class="text-right">EIS (Emp)</th>' +
            '<th class="text-right">Other Ded.</th><th class="text-right">PCB</th><th class="text-right">Net Pay</th><th></th></tr>' +
            items.map(it => `
            <tr data-item-row="${it.id}">
                <td>${esc(it.employee_name)}<br><span class="muted">${esc(it.employee_no)}</span></td>
                <td class="text-right">${money(it.basic_salary)}</td>
                <td class="text-right">${money(it.allowances)}</td>
                <td class="text-right">${money(it.overtime)}</td>
                <td class="text-right">${money(it.epf_employee)}</td>
                <td class="text-right">${money(it.socso_employee)}</td>
                <td class="text-right">${money(it.eis_employee)}</td>
                <td class="text-right">${money(it.other_deductions)}</td>
                <td class="text-right">${money(it.pcb)}</td>
                <td class="text-right"><strong>${money(it.net_pay)}</strong></td>
                <td><button type="button" class="btn secondary small" data-toggle-edit="${it.id}">Edit</button>
                    <button type="button" class="btn secondary small" data-payslip="${it.id}">Payslip</button></td>
            </tr>
            <tr id="edit-${it.id}" style="display:none;background:#fafbfc;">
                <td colspan="11">
                    <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">
                        <div><label style="margin-top:0;">Allowances</label><input type="number" step="0.01" class="pi-allowances" value="${it.allowances}" style="width:110px;"></div>
                        <div><label style="margin-top:0;">Overtime</label><input type="number" step="0.01" class="pi-overtime" value="${it.overtime}" style="width:110px;"></div>
                        <div><label style="margin-top:0;">Other Deductions</label><input type="number" step="0.01" class="pi-deductions" value="${it.other_deductions}" style="width:110px;"></div>
                        <div><label style="margin-top:0;">PCB</label><input type="number" step="0.01" class="pi-pcb" value="${it.pcb}" style="width:110px;"></div>
                        <button type="button" class="btn small" data-save-item="${it.id}">Save</button>
                    </div>
                </td>
            </tr>`).join('');

        table.querySelectorAll('[data-toggle-edit]').forEach(btn => btn.addEventListener('click', () => {
            const row = document.getElementById('edit-' + btn.dataset.toggleEdit);
            row.style.display = row.style.display === 'none' ? 'table-row' : 'none';
        }));
        table.querySelectorAll('[data-payslip]').forEach(btn => btn.addEventListener('click', () => {
            const item = items.find(i => i.id == btn.dataset.payslip);
            generatePayslipPdf(item, run.run_month);
        }));
        table.querySelectorAll('[data-save-item]').forEach(btn => btn.addEventListener('click', async () => {
            const id = btn.dataset.saveItem;
            const editRow = document.getElementById('edit-' + id);
            await api('/payroll-items/' + id, { method: 'PUT', body: JSON.stringify({
                allowances: editRow.querySelector('.pi-allowances').value,
                overtime: editRow.querySelector('.pi-overtime').value,
                other_deductions: editRow.querySelector('.pi-deductions').value,
                pcb: editRow.querySelector('.pi-pcb').value,
            })});
            loadPayrollMonth(month);
        }));
    } else {
        table.innerHTML = '<tr><td class="empty-state">No active employees to pay for this month.</td></tr>';
    }

    loadPayrollRuns();
}

function generatePayslipPdf(item, runMonth) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const label = new Date(runMonth + '-01').toLocaleString('en-US', { month: 'long', year: 'numeric' });
    const gross = item.basic_salary + item.allowances + item.overtime;
    const textX = addLetterhead(doc);

    doc.setFontSize(16); doc.text(BRAND.company_name || 'My Accounting', textX, 16);
    doc.setFontSize(10); doc.text('Payslip — ' + label, 14, 26);

    doc.text(`Employee: ${item.employee_name} (${item.employee_no})`, 14, 36);
    doc.text(`Position: ${item.position || ''}`, 14, 41);

    doc.autoTable({
        startY: 44,
        head: [['Earnings', 'Amount', 'Deductions', 'Amount']],
        body: [
            ['Basic Salary', money(item.basic_salary), 'EPF (Employee)', money(item.epf_employee)],
            ['Allowances', money(item.allowances), 'SOCSO (Employee)', money(item.socso_employee)],
            ['Overtime', money(item.overtime), 'EIS (Employee)', money(item.eis_employee)],
            ['', '', 'PCB (Tax)', money(item.pcb)],
            ['', '', 'Other Deductions', money(item.other_deductions)],
        ],
    });

    let y = doc.lastAutoTable.finalY + 8;
    doc.setFont(undefined, 'bold');
    doc.text('Gross Pay: ' + money(gross), 14, y);
    doc.text('Net Pay: ' + money(item.net_pay), 120, y);
    doc.setFont(undefined, 'normal');

    y += 10;
    doc.autoTable({
        startY: y,
        head: [['Employer Contributions', 'Amount']],
        body: [
            ['EPF (Employer)', money(item.epf_employer)],
            ['SOCSO (Employer)', money(item.socso_employer)],
            ['EIS (Employer)', money(item.eis_employer)],
        ],
    });

    doc.setFontSize(8);
    doc.text('Statutory contributions are estimated — verify against official KWSP/PERKESO/LHDN tables.', 14, doc.lastAutoTable.finalY + 10);

    doc.save(`Payslip_${item.employee_no}_${runMonth}.pdf`);
}

// ===================== Settings / Branding =====================

let BRAND = { company_name: 'My Accounting', logo_data_url: null };

async function loadBranding() {
    try {
        BRAND = await api('/settings');
        applyBranding();
    } catch {
        // fall back to defaults silently — branding isn't critical path
    }
}

function applyBranding() {
    document.getElementById('brandName').textContent = BRAND.company_name || 'My Accounting';
    document.title = BRAND.company_name || 'My Accounting';

    const logoEl = document.getElementById('brandLogo');
    if (BRAND.logo_data_url) {
        logoEl.src = BRAND.logo_data_url;
        logoEl.style.display = 'inline-block';
    } else {
        logoEl.style.display = 'none';
    }
}

function wireSettings() {
    document.getElementById('settingsLogoFile').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 700 * 1024) {
            alert('That image is a bit large — please use a file under ~650KB so it stays fast to load.');
            e.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            document.getElementById('settingsLogoPreview').src = reader.result;
            document.getElementById('settingsLogoPreview').style.display = 'inline-block';
            document.getElementById('settingsNoLogo').style.display = 'none';
            document.getElementById('settingsLogoFile').dataset.pendingDataUrl = reader.result;
        };
        reader.readAsDataURL(file);
    });

    document.getElementById('removeLogoBtn').addEventListener('click', () => {
        document.getElementById('settingsLogoFile').value = '';
        document.getElementById('settingsLogoFile').dataset.pendingDataUrl = '';
        document.getElementById('settingsLogoFile').dataset.removed = '1';
        document.getElementById('settingsLogoPreview').style.display = 'none';
        document.getElementById('settingsNoLogo').style.display = 'inline';
    });

    document.getElementById('settingsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fileInput = document.getElementById('settingsLogoFile');
        const removed = fileInput.dataset.removed === '1';
        const pending = fileInput.dataset.pendingDataUrl;

        let logoDataUrl;
        if (removed) {
            logoDataUrl = null;
        } else if (pending) {
            logoDataUrl = pending;
        } else {
            logoDataUrl = BRAND.logo_data_url || null;
        }

        try {
            await api('/settings', { method: 'POST', body: JSON.stringify({
                company_name: document.getElementById('settingsCompanyName').value,
                logo_data_url: logoDataUrl,
            })});
            await loadBranding();
            fileInput.dataset.removed = '';
            fileInput.dataset.pendingDataUrl = '';
            alert('Settings saved.');
        } catch (err) {
            alert('Could not save settings: ' + err.message);
        }
    });
}

function loadSettingsSection() {
    document.getElementById('settingsCompanyName').value = BRAND.company_name || '';
    const preview = document.getElementById('settingsLogoPreview');
    const noLogo = document.getElementById('settingsNoLogo');
    if (BRAND.logo_data_url) {
        preview.src = BRAND.logo_data_url;
        preview.style.display = 'inline-block';
        noLogo.style.display = 'none';
    } else {
        preview.style.display = 'none';
        noLogo.style.display = 'inline';
    }
    document.getElementById('settingsLogoFile').value = '';
    document.getElementById('settingsLogoFile').dataset.pendingDataUrl = '';
    document.getElementById('settingsLogoFile').dataset.removed = '';
}

// ===================== Users =====================

function wireUsers() {
    document.getElementById('userForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
            await api('/users', { method: 'POST', body: JSON.stringify({
                name: f.name.value, email: f.email.value, password: f.password.value, role: f.role.value,
            })});
            f.reset();
            loadUsers();
        } catch (err) {
            alert('Could not add user: ' + err.message);
        }
    });

    document.getElementById('usersTable').addEventListener('click', async (e) => {
        const roleBtn = e.target.closest('[data-edit-role]');
        const activeBtn = e.target.closest('[data-toggle-active]');
        const resetBtn = e.target.closest('[data-reset-password]');
        const deleteBtn = e.target.closest('[data-delete-user]');
        const btn = roleBtn || activeBtn || resetBtn || deleteBtn;
        if (!btn) return;
        const u = USERS_CACHE.find(x => x.id == btn.dataset.editRole || x.id == btn.dataset.toggleActive
            || x.id == btn.dataset.resetPassword || x.id == btn.dataset.deleteUser);
        if (roleBtn) {
            const newRole = prompt('Role (admin, staff, viewer):', u.role);
            if (newRole && ['admin', 'staff', 'viewer'].includes(newRole)) {
                try {
                    await api('/users/' + u.id, { method: 'PUT', body: JSON.stringify({
                        name: u.name, email: u.email, role: newRole, active: u.active,
                    })});
                    loadUsers();
                } catch (err) {
                    alert('Could not update role: ' + err.message);
                }
            } else if (newRole) {
                alert('Role must be admin, staff, or viewer.');
            }
        }
        if (activeBtn) {
            try {
                await api('/users/' + u.id, { method: 'PUT', body: JSON.stringify({
                    name: u.name, email: u.email, role: u.role, active: u.active ? 0 : 1,
                })});
                loadUsers();
            } catch (err) {
                alert('Could not update user: ' + err.message);
            }
        }
        if (resetBtn) {
            const newPassword = prompt('New password (min 8 characters) for ' + u.name + ':');
            if (newPassword) {
                try {
                    await api('/users/' + u.id, { method: 'PUT', body: JSON.stringify({
                        name: u.name, email: u.email, role: u.role, active: u.active, password: newPassword,
                    })});
                    alert('Password updated.');
                } catch (err) {
                    alert('Could not reset password: ' + err.message);
                }
            }
        }
        if (deleteBtn && confirm('Delete this user?')) {
            try {
                await api('/users/' + u.id, { method: 'DELETE' });
                loadUsers();
            } catch (err) {
                alert('Could not delete user: ' + err.message);
            }
        }
    });
}

let USERS_CACHE = [];

async function loadUsers() {
    const rows = await api('/users');
    USERS_CACHE = rows;
    document.getElementById('usersCount').textContent = `All Users (${rows.length})`;
    const table = document.getElementById('usersTable');
    if (rows.length) {
        table.innerHTML = '<tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th></th></tr>' +
            rows.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${u.active ? 'Yes' : 'No'}</td>
                <td>
                    <button class="btn secondary small" data-edit-role="${u.id}">Change Role</button>
                    <button class="btn secondary small" data-toggle-active="${u.id}">${u.active ? 'Deactivate' : 'Activate'}</button>
                    <button class="btn secondary small" data-reset-password="${u.id}">Reset Password</button>
                    <button class="btn danger small" data-delete-user="${u.id}">Delete</button>
                </td></tr>`).join('');
    } else {
        table.innerHTML = '<tr><td class="empty-state">No users yet.</td></tr>';
    }
}
