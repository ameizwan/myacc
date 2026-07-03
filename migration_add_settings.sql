-- Run this ONCE against your existing D1 database to add company branding support:
-- npx wrangler d1 execute accounting-db --remote --file=./migration_add_settings.sql
--
-- Safe to run even if already applied (uses IF NOT EXISTS / OR IGNORE).

CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    company_name TEXT NOT NULL DEFAULT 'My Accounting',
    logo_data_url TEXT,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO settings (id, company_name) VALUES (1, 'My Accounting');
