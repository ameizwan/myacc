# My Accounting — Cloudflare Pages Edition

Same app as the cPanel/PHP version — customers, quotations, invoices, payments,
expenses, dashboard, monthly reports, and full HR (employees, leave, payroll) —
rebuilt to run entirely on Cloudflare's free tier:

- **Cloudflare Pages** — static frontend (`/public`) + serverless API (`/functions`)
- **Cloudflare D1** — SQLite-compatible database (free tier: 5GB storage, 5M rows read/day)
- **PDF & Excel** generated client-side in the browser (jsPDF + SheetJS, no server dependency)

No PHP, no MySQL, no cPanel needed. Deploy via dashboard upload or the `wrangler` CLI.

## 1. Create the D1 database
Easiest via dashboard: **Cloudflare Dashboard → Workers & Pages → D1 → Create database**,
name it `accounting-db`. Copy the **Database ID** it gives you.

Or via CLI:
```
npx wrangler d1 create accounting-db
```
Either way, paste the resulting database ID into `wrangler.toml` in place of
`REPLACE_WITH_YOUR_D1_DATABASE_ID`.

## 2. Import the schema
```
npx wrangler d1 execute accounting-db --remote --file=./schema.sql
npx wrangler d1 execute accounting-db --remote --file=./migration_add_settings.sql
npx wrangler d1 execute accounting-db --remote --file=./migration_add_ledger.sql
npx wrangler d1 execute accounting-db --remote --file=./migration_add_purchases.sql
npx wrangler d1 execute accounting-db --remote --file=./migration_add_purchase_orders.sql
npx wrangler d1 execute accounting-db --remote --file=./migration_add_banking.sql
npx wrangler d1 execute accounting-db --remote --file=./migration_add_user_roles.sql
npx wrangler d1 execute accounting-db --remote --file=./migration_add_invoice_share_links.sql
```
`migration_add_ledger.sql` adds the double-entry ledger (Chart of Accounts, Journal,
General Ledger) that Invoices/Payments/Expenses/Payroll post into automatically.
`migration_add_purchases.sql` adds the purchasing side (Suppliers, Bills, Bill Payments)
that posts to Accounts Payable, mirroring the sales side. `migration_add_purchase_orders.sql`
adds Purchase Orders (convert to Bill, mirroring Quotations → Invoices). `migration_add_banking.sql`
adds multiple bank accounts, a per-account register, and CSV reconciliation, replacing the
single hardcoded Bank account used by earlier phases. `migration_add_user_roles.sql` adds
admin/staff/viewer roles — your existing account is automatically backfilled as `admin`.
`migration_add_invoice_share_links.sql` adds a `share_token` column to invoices so each
one can get a no-login public link for the customer.
Run migrations in this order — each depends on the ones before it.

## 3. Create the Pages project
**Option A — Dashboard (no CLI needed):**
1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Upload assets
2. Upload this whole folder (or drag the zip contents in)
3. After the first deploy, go to the project → Settings → Functions → **D1 database bindings**
   → add binding: variable name `DB`, database `accounting-db`

**Option B — CLI:**
```
npx wrangler pages deploy public --project-name=my-accounting
```
Then bind D1 the same way via the dashboard (Settings → Functions → D1 bindings),
or add it to `wrangler.toml` (already scaffolded — just fill in the database_id) and redeploy.

## 4. Set your setup key
Dashboard → your Pages project → Settings → Environment Variables → add:
```
SETUP_KEY = <any long random string you make up>
```
This protects the one-time admin-creation endpoint. Redeploy after adding it
(env var changes require a new deployment to take effect).

## 5. Create your admin login
Call the setup endpoint once (replace values):
```bash
curl -X POST https://your-project.pages.dev/api/setup \
  -H "Content-Type: application/json" \
  -H "X-Setup-Key: <the SETUP_KEY you set>" \
  -d '{"name":"Amir","email":"you@example.com","password":"yourpassword123"}'
```
No need to delete anything afterward — unlike a plain PHP file, this endpoint
is inert without the secret key. You can rotate/remove `SETUP_KEY` later if you want to lock it down further.

## 6. Log in
Visit `https://your-project.pages.dev` and log in with the account you just created.

## What's included
Same core feature set as the PHP version, plus a full double-entry ledger:
- **Dashboard** — revenue, outstanding, expenses, overdue count, active employees, pending leave
- **Customers, Quotations (→ convert to invoice), Invoices (PDF), Payments, Expenses**
- **Customer invoice links** — "Share Link" on any invoice mints a token-based public URL (`/invoice.html?token=...`) where the customer can view the invoice, its payment history, and your bank account details, and download the PDF, with no login required. "Revoke Link" invalidates it instantly; "Share Link" mints a fresh one afterward.
- **Purchases** — Suppliers, Purchase Orders (→ convert to bill), Bills (multi-line, per-line expense/asset account), Bill Payments — the Accounts Payable mirror of Quotations/Invoices/Payments
- **Banking** — multiple bank/cash accounts (each backed by its own ledger account), per-account register with running balance, Deposit/Withdrawal/Transfer entry, CSV bank-statement reconciliation with auto-match + manual toggle
- **Accounting** — Chart of Accounts (CRUD, income/expense/asset/liability/equity), Journal (auto-posted entries from invoices/payments/expenses/payroll/bills/bill payments, plus manual journal entries), General Ledger
- **Reports** — Monthly Summary (pick any month, download PDF/Excel), Trial Balance, Profit & Loss, Balance Sheet (all as-of/date-range filterable, PDF/Excel export)
- **HR** — Employees, Leave (approve/reject), Payroll (auto EPF/SOCSO/EIS estimate, editable allowances/deductions/PCB, payslip PDF, auto-posts to the ledger)
- **Multi-user roles** — Admin (full access, including user management, settings, Chart of Accounts, bank account setup, and manual journal entries), Staff (day-to-day bookkeeping — invoices, bills, payments, expenses, HR, reconciliation), Viewer (read-only everywhere)

### ⚠️ Statutory contribution note
Same simplified flat-percentage EPF/SOCSO/EIS estimates as the PHP version
(`functions/_utils.js` → `calcStatutory()`). Fine for internal budgeting —
verify against official KWSP/PERKESO/LHDN tables before real payroll submission.

## How this differs technically from the PHP version
| | PHP/cPanel version | Cloudflare version |
|---|---|---|
| Backend | PHP scripts | Pages Functions (JS, file-based routing under `/functions/api`) |
| Database | MySQL | D1 (SQLite) |
| Auth | PHP session + bcrypt | HttpOnly cookie session in D1 + PBKDF2 (Web Crypto, no deps) |
| PDF generation | dompdf (server-side) | jsPDF (client-side, in-browser) |
| Excel generation | PhpSpreadsheet (server-side) | SheetJS (client-side, in-browser) |
| Hosting cost | ~RM 10–20/month shared hosting | Free tier covers this comfortably |

Functionally the two versions behave the same way — same schema shape, same
workflows, same reports. Pick whichever matches where you'd rather manage
infra: cPanel (`accounting-app.zip`) or Cloudflare (this one).

## Local development (optional)
```
npx wrangler pages dev public --d1=DB=accounting-db
```

## Extending later
- Recurring invoices
- Inventory / product catalog
- Multi-currency
- Malaysia e-Invoice (LHDN) compliance
- KV or R2 for storing generated PDF/Excel copies server-side if you want a history archive
