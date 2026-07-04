-- Run this ONCE against your existing D1 database to add customer-facing
-- shareable invoice links (view invoice + payment instructions, no login required):
-- npx wrangler d1 execute accounting-db --remote --file=./migration_add_invoice_share_links.sql
--
-- Purely additive — safe to run even if already applied.
-- SQLite won't let ALTER TABLE ADD COLUMN carry a UNIQUE constraint directly,
-- so the uniqueness is enforced via a separate index instead.

ALTER TABLE invoices ADD COLUMN share_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_share_token ON invoices(share_token);
