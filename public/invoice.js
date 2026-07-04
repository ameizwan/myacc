const CURRENCY = 'RM';

function money(n) {
    return CURRENCY + ' ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function esc(str) {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
}

let INVOICE = null;

async function loadInvoice() {
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) return showError();

    let inv;
    try {
        const res = await fetch('/api/public/invoice/' + encodeURIComponent(token));
        if (!res.ok) return showError();
        inv = await res.json();
    } catch {
        return showError();
    }

    INVOICE = inv;
    renderInvoice(inv);
}

function showError() {
    document.getElementById('loadingState').style.display = 'none';
    document.getElementById('errorState').style.display = 'block';
}

function renderInvoice(inv) {
    document.getElementById('loadingState').style.display = 'none';
    document.getElementById('payPage').style.display = 'block';

    document.title = 'Invoice ' + inv.invoice_no;
    document.getElementById('brandName').textContent = inv.settings.company_name || 'My Accounting';
    if (inv.settings.logo_data_url) {
        const logo = document.getElementById('brandLogo');
        logo.src = inv.settings.logo_data_url;
        logo.style.display = 'inline-block';
    }

    document.getElementById('invoiceNo').textContent = inv.invoice_no;
    document.getElementById('customerName').textContent = inv.company ? `${inv.customer_name} (${inv.company})` : inv.customer_name;
    document.getElementById('statusBadge').textContent = inv.status;
    document.getElementById('statusBadge').className = 'badge ' + inv.status;
    document.getElementById('invoiceDate').textContent = inv.invoice_date;
    document.getElementById('dueDate').textContent = inv.due_date || '—';

    document.getElementById('itemsTable').innerHTML =
        '<tr><th>Description</th><th>Qty</th><th>Unit Price</th><th>Line Total</th></tr>' +
        inv.items.map(it => `<tr><td>${esc(it.description)}</td><td>${it.qty}</td><td>${money(it.unit_price)}</td><td>${money(it.line_total)}</td></tr>`).join('');

    document.getElementById('subtotal').textContent = money(inv.subtotal);
    document.getElementById('taxLabel').textContent = `Tax (${inv.tax_percent}%)`;
    document.getElementById('taxAmount').textContent = money(inv.tax_amount);
    document.getElementById('total').textContent = money(inv.total);
    document.getElementById('amountPaid').textContent = money(inv.amount_paid);
    document.getElementById('balanceDue').textContent = money(inv.total - inv.amount_paid);

    document.getElementById('notesBlock').textContent = inv.notes ? 'Notes: ' + inv.notes : '';

    if (inv.payments.length) {
        document.getElementById('paymentsPanel').style.display = 'block';
        document.getElementById('paymentsTable').innerHTML =
            '<tr><th>Date</th><th>Amount</th><th>Method</th></tr>' +
            inv.payments.map(p => `<tr><td>${esc(p.payment_date)}</td><td>${money(p.amount)}</td><td>${esc(p.method.replace('_', ' '))}</td></tr>`).join('');
    }

    const balanceDue = inv.total - inv.amount_paid;
    if (balanceDue > 0 && inv.bank_accounts.length && inv.status !== 'void') {
        document.getElementById('bankPanel').style.display = 'block';
        document.getElementById('bankAccounts').innerHTML = inv.bank_accounts.map(b => `
            <div class="bank-card">
                <strong>${esc(b.name)}</strong><br>
                ${b.bank_name ? esc(b.bank_name) + '<br>' : ''}
                ${b.account_number ? 'Account No: ' + esc(b.account_number) : ''}
            </div>`).join('');
    }
}

function downloadInvoicePdf(inv) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let textX = 14;
    if (inv.settings.logo_data_url) {
        try {
            const format = inv.settings.logo_data_url.includes('image/png') ? 'PNG' : 'JPEG';
            doc.addImage(inv.settings.logo_data_url, format, textX, 6, 0, 14);
            textX += 46;
        } catch {
            // unsupported image format (e.g. SVG) — skip the logo, PDF still generates
        }
    }
    doc.setFontSize(11); doc.text(inv.settings.company_name || 'My Accounting', textX, 16);
    doc.setFontSize(18); doc.text('INVOICE', 14, 28);
    doc.setFontSize(10); doc.text(inv.invoice_no, 14, 35);
    doc.text('Status: ' + inv.status, 14, 40);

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

document.getElementById('downloadPdfBtn').addEventListener('click', () => INVOICE && downloadInvoicePdf(INVOICE));

loadInvoice();
