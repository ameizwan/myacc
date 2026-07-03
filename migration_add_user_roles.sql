-- Run this ONCE against your existing D1 database to add multi-user roles:
-- npx wrangler d1 execute accounting-db --remote --file=./migration_add_user_roles.sql
--
-- Purely additive. Existing user(s) are backfilled as 'admin' (they're the original
-- account holder), since role defaults apply to existing rows automatically.

ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
