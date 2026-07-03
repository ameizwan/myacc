-- Run this ONCE against your existing D1 database to add the purchasing side
-- (Suppliers, Bills, Bill Payments — the AP mirror of Customers/Invoices/Payments):
-- npx wrangler d1 execute accounting-db --remote --file=./migration_add_purchases.sql
--
-- Safe to run even if already applied (uses IF NOT EXISTS / OR IGNORE), except the
-- journal_entries rebuild step below, which is a one-time schema widening.

CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    company TEXT,
    email TEXT,
    phone TEXT,
    address TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_no TEXT NOT NULL UNIQUE,
    supplier_id INTEGER NOT NULL,
    bill_date TEXT NOT NULL,
    due_date TEXT,
    status TEXT DEFAULT 'unpaid' CHECK (status IN ('unpaid','partial','paid','overdue','void')),
    subtotal REAL DEFAULT 0,
    tax_percent REAL DEFAULT 0,
    tax_amount REAL DEFAULT 0,
    total REAL DEFAULT 0,
    amount_paid REAL DEFAULT 0,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);

CREATE TABLE IF NOT EXISTS bill_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_id INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    description TEXT NOT NULL,
    qty REAL NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL DEFAULT 0,
    FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id)
);

CREATE TABLE IF NOT EXISTS bill_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_id INTEGER NOT NULL,
    payment_date TEXT NOT NULL,
    amount REAL NOT NULL,
    method TEXT DEFAULT 'bank_transfer' CHECK (method IN ('bank_transfer','cash','cheque','online','other')),
    reference TEXT,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bill_id) REFERENCES bills(id)
);

INSERT OR IGNORE INTO chart_of_accounts (code, name, type, normal_balance, is_system) VALUES
('6200', 'Purchase Tax Expense', 'expense', 'debit', 1);

-- Widen journal_entries.source_type CHECK to include 'bill' and 'bill_payment'.
-- SQLite can't ALTER a CHECK constraint, so rebuild the table (data preserved).
--
-- IMPORTANT: SQLite's ALTER TABLE ... RENAME automatically rewrites any REFERENCES
-- clause in *other* tables that pointed at the renamed table, so journal_lines' FK
-- ends up permanently repointed at "journal_entries_old" the moment journal_entries
-- is renamed -- confirmed via isolated testing (this holds even with
-- `PRAGMA legacy_alter_table=ON` and even with `PRAGMA foreign_keys=OFF`, neither of
-- which D1/this SQLite version honored the way older docs describe). That leaves
-- journal_lines permanently broken once journal_entries_old is dropped. The only
-- reliable fix is to rebuild BOTH tables: snapshot journal_lines, rebuild
-- journal_entries, drop+recreate journal_lines so its FK re-declares against the new
-- journal_entries by name, then restore the snapshot.
CREATE TABLE journal_lines_backup AS SELECT * FROM journal_lines;

ALTER TABLE journal_entries RENAME TO journal_entries_old;

CREATE TABLE journal_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_no TEXT NOT NULL UNIQUE,
    entry_date TEXT NOT NULL,
    memo TEXT,
    source_type TEXT NOT NULL CHECK (source_type IN ('invoice','payment','expense','payroll_run','manual','bill','bill_payment')),
    source_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO journal_entries (id, entry_no, entry_date, memo, source_type, source_id, created_at)
SELECT id, entry_no, entry_date, memo, source_type, source_id, created_at FROM journal_entries_old;

DROP TABLE journal_lines;
DROP TABLE journal_entries_old;

CREATE TABLE journal_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    journal_entry_id INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    debit REAL NOT NULL DEFAULT 0,
    credit REAL NOT NULL DEFAULT 0,
    description TEXT,
    FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id)
);
INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, description)
SELECT id, journal_entry_id, account_id, debit, credit, description FROM journal_lines_backup;
DROP TABLE journal_lines_backup;

CREATE INDEX IF NOT EXISTS idx_journal_entries_source ON journal_entries(source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(account_id);
