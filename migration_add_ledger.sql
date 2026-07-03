-- Run this ONCE against your existing D1 database to add the double-entry ledger:
-- npx wrangler d1 execute accounting-db --remote --file=./migration_add_ledger.sql
--
-- Safe to run even if already applied (uses IF NOT EXISTS / OR IGNORE).

CREATE TABLE IF NOT EXISTS chart_of_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
    normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit','credit')),
    is_system INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS journal_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_no TEXT NOT NULL UNIQUE,
    entry_date TEXT NOT NULL,
    memo TEXT,
    source_type TEXT NOT NULL CHECK (source_type IN ('invoice','payment','expense','payroll_run','manual')),
    source_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_journal_entries_source ON journal_entries(source_type, source_id);

CREATE TABLE IF NOT EXISTS journal_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    journal_entry_id INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    debit REAL NOT NULL DEFAULT 0,
    credit REAL NOT NULL DEFAULT 0,
    description TEXT,
    FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id)
);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(account_id);

-- Link expense/income categories to specific ledger accounts (nullable — existing
-- rows are backfilled below; new categories can be added without an account and
-- will fall back to Miscellaneous Expense at posting time).
ALTER TABLE categories ADD COLUMN account_id INTEGER REFERENCES chart_of_accounts(id);

-- ---- Seed chart of accounts (Malaysian SME defaults) ----
INSERT OR IGNORE INTO chart_of_accounts (code, name, type, normal_balance, is_system) VALUES
('1010', 'Bank', 'asset', 'debit', 1),
('1100', 'Accounts Receivable', 'asset', 'debit', 1),
('2000', 'Accounts Payable', 'liability', 'credit', 1),
('2100', 'Tax Payable', 'liability', 'credit', 1),
('2200', 'EPF Payable', 'liability', 'credit', 1),
('2210', 'SOCSO Payable', 'liability', 'credit', 1),
('2220', 'EIS Payable', 'liability', 'credit', 1),
('2230', 'PCB Payable', 'liability', 'credit', 1),
('2300', 'Net Salaries Payable', 'liability', 'credit', 1),
('3000', 'Owner''s Equity', 'equity', 'credit', 1),
('3900', 'Retained Earnings', 'equity', 'credit', 1),
('4000', 'Sales Revenue', 'income', 'credit', 1),
('4010', 'Service Revenue', 'income', 'credit', 1),
('5000', 'Cost of Goods Sold', 'expense', 'debit', 1),
('6000', 'Salaries & Wages', 'expense', 'debit', 1),
('6010', 'EPF Employer Contribution', 'expense', 'debit', 1),
('6020', 'SOCSO Employer Contribution', 'expense', 'debit', 1),
('6030', 'EIS Employer Contribution', 'expense', 'debit', 1),
('6100', 'Office Supplies Expense', 'expense', 'debit', 1),
('6110', 'Utilities Expense', 'expense', 'debit', 1),
('6120', 'Transport Expense', 'expense', 'debit', 1),
('6190', 'Miscellaneous Expense', 'expense', 'debit', 1);

-- ---- Wire existing seeded categories to their matching expense accounts ----
UPDATE categories SET account_id = (SELECT id FROM chart_of_accounts WHERE code = '6100') WHERE name = 'Office Supplies' AND account_id IS NULL;
UPDATE categories SET account_id = (SELECT id FROM chart_of_accounts WHERE code = '6110') WHERE name = 'Utilities' AND account_id IS NULL;
UPDATE categories SET account_id = (SELECT id FROM chart_of_accounts WHERE code = '6120') WHERE name = 'Transport' AND account_id IS NULL;
UPDATE categories SET account_id = (SELECT id FROM chart_of_accounts WHERE code = '6190') WHERE name = 'Misc' AND account_id IS NULL;
