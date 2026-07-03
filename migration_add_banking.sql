-- Run this ONCE against your existing D1 database to add the Banking module
-- (multiple bank accounts, register, deposit/withdrawal/transfer, reconciliation):
-- npx wrangler d1 execute accounting-db --remote --file=./migration_add_banking.sql
--
-- Purely additive — safe to run even if already applied (uses IF NOT EXISTS / OR IGNORE).
-- A bank account is just a chart_of_accounts row (type=asset) plus this metadata table,
-- so Trial Balance/Balance Sheet/Journal/manual-entry pickers already work with it.

CREATE TABLE IF NOT EXISTS bank_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    account_number TEXT,
    bank_name TEXT,
    opening_balance REAL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id)
);

ALTER TABLE journal_lines ADD COLUMN reconciled_at TEXT;

-- Seed: link the existing '1010 Bank' system account as the default/first bank account,
-- so all existing ledger history from prior phases stays exactly as-is.
INSERT OR IGNORE INTO bank_accounts (account_id, name)
SELECT id, 'Main Bank Account' FROM chart_of_accounts WHERE code = '1010';
