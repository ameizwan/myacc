-- Run this ONCE against your existing D1 database to add Purchase Orders
-- (draft/sent/accepted -> convert to Bill, mirroring Quotations -> Invoices):
-- npx wrangler d1 execute accounting-db --remote --file=./migration_add_purchase_orders.sql
--
-- Purely additive (no rebuild of existing tables needed) — safe to run even if already
-- applied (uses IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS purchase_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    po_no TEXT NOT NULL UNIQUE,
    supplier_id INTEGER NOT NULL,
    po_date TEXT NOT NULL,
    valid_until TEXT,
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft','sent','accepted','rejected','converted')),
    subtotal REAL DEFAULT 0,
    tax_percent REAL DEFAULT 0,
    tax_amount REAL DEFAULT 0,
    total REAL DEFAULT 0,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_order_id INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    description TEXT NOT NULL,
    qty REAL NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL DEFAULT 0,
    FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id)
);

ALTER TABLE bills ADD COLUMN purchase_order_id INTEGER REFERENCES purchase_orders(id);
