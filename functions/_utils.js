// Shared helpers for all Pages Functions. Filenames starting with "_" are not routed.

export function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

export function badRequest(message) {
    return json({ error: message }, 400);
}

export function unauthorized() {
    return json({ error: 'Unauthorized' }, 401);
}

export function forbidden(message = 'Forbidden') {
    return json({ error: message }, 403);
}

// ---- Password hashing (PBKDF2-SHA256, no external deps — runs natively in Workers) ----

function bufToBase64(buf) {
    return btoa(String.fromCharCode(...new Uint8Array(buf)));
}
function base64ToBuf(b64) {
    return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

export async function hashPassword(password, saltB64 = null) {
    const enc = new TextEncoder();
    const salt = saltB64 ? base64ToBuf(saltB64) : crypto.getRandomValues(new Uint8Array(16));
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        keyMaterial,
        256
    );
    return { salt: bufToBase64(salt), hash: bufToBase64(bits) };
}

export async function verifyPassword(password, saltB64, hashB64) {
    const result = await hashPassword(password, saltB64);
    return result.hash === hashB64;
}

// ---- Sessions ----

export function generateToken() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return bufToBase64(bytes).replace(/[+/=]/g, '');
}

export function parseCookies(request) {
    const header = request.headers.get('Cookie') || '';
    const cookies = {};
    header.split(';').forEach(pair => {
        const idx = pair.indexOf('=');
        if (idx > -1) {
            cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
        }
    });
    return cookies;
}

export function sessionCookieHeader(token, maxAgeSeconds) {
    return `session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`;
}

export function clearCookieHeader() {
    return `session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export async function getCurrentUser(request, env) {
    const cookies = parseCookies(request);
    const token = cookies['session'];
    if (!token) return null;

    const row = await env.DB.prepare(
        `SELECT s.token, s.expires_at, u.id, u.name, u.email, u.role, u.active
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
    ).bind(token).first();

    if (!row) return null;
    if (new Date(row.expires_at) < new Date()) return null;
    if (!row.active) return null;

    return { id: row.id, name: row.name, email: row.email, role: row.role };
}

// ---- Document numbering (INV-2026-0001 style) ----

export async function nextDocNo(env, table, col, prefix) {
    const year = new Date().getFullYear();
    const like = `${prefix}-${year}-%`;
    const row = await env.DB.prepare(
        `SELECT ${col} as val FROM ${table} WHERE ${col} LIKE ? ORDER BY id DESC LIMIT 1`
    ).bind(like).first();

    let num = 1;
    if (row && row.val) {
        const parts = row.val.split('-');
        num = parseInt(parts[parts.length - 1], 10) + 1;
    }
    return `${prefix}-${year}-${String(num).padStart(4, '0')}`;
}

// ---- Simplified Malaysian statutory contributions ----
// NOTE: flat-percentage estimate for budgeting. Verify against official
// KWSP/PERKESO/LHDN bracket tables before using for real payroll submission.

export function calcStatutory(basicSalary) {
    const wage = Number(basicSalary) || 0;
    const ceiling = 5000;
    const capped = Math.min(wage, ceiling);

    return {
        epf_employee: round2(wage * 0.11),
        epf_employer: round2(wage * 0.13),
        socso_employee: round2(capped * 0.005),
        socso_employer: round2(capped * 0.0175),
        eis_employee: round2(capped * 0.002),
        eis_employer: round2(capped * 0.002),
    };
}

export function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

// ---- Invoice status recalculation ----

// ---- Double-entry ledger ----

export const ACCOUNT_CODES = {
    BANK: '1010',
    AR: '1100',
    AP: '2000',
    TAX_PAYABLE: '2100',
    EPF_PAYABLE: '2200',
    SOCSO_PAYABLE: '2210',
    EIS_PAYABLE: '2220',
    PCB_PAYABLE: '2230',
    NET_SALARIES_PAYABLE: '2300',
    OWNERS_EQUITY: '3000',
    RETAINED_EARNINGS: '3900',
    SALES_REVENUE: '4000',
    SERVICE_REVENUE: '4010',
    COGS: '5000',
    SALARIES_EXPENSE: '6000',
    EPF_EXPENSE: '6010',
    SOCSO_EXPENSE: '6020',
    EIS_EXPENSE: '6030',
    MISC_EXPENSE: '6190',
    PURCHASE_TAX_EXPENSE: '6200',
};

export async function getAccountId(env, code, cache = null) {
    if (cache && cache.has(code)) return cache.get(code);
    const row = await env.DB.prepare(`SELECT id FROM chart_of_accounts WHERE code = ?`).bind(code).first();
    if (!row) throw new Error(`Unknown account code: ${code}`);
    if (cache) cache.set(code, row.id);
    return row.id;
}

export async function postJournalEntry(env, { entry_date, memo = '', source_type, source_id = null, lines }) {
    const totalDebit = round2(lines.reduce((s, l) => s + (Number(l.debit) || 0), 0));
    const totalCredit = round2(lines.reduce((s, l) => s + (Number(l.credit) || 0), 0));
    if (totalDebit !== totalCredit) {
        throw new Error(`Journal entry not balanced: debits ${totalDebit} != credits ${totalCredit}`);
    }
    if (totalDebit === 0) {
        throw new Error('Journal entry has no amount');
    }

    const entryNo = await nextDocNo(env, 'journal_entries', 'entry_no', 'JE');
    const result = await env.DB.prepare(
        `INSERT INTO journal_entries (entry_no, entry_date, memo, source_type, source_id) VALUES (?, ?, ?, ?, ?)`
    ).bind(entryNo, entry_date, memo, source_type, source_id).run();

    const journalEntryId = result.meta.last_row_id;
    for (const line of lines) {
        if (!line.debit && !line.credit) continue;
        await env.DB.prepare(
            `INSERT INTO journal_lines (journal_entry_id, account_id, debit, credit, description) VALUES (?, ?, ?, ?, ?)`
        ).bind(journalEntryId, line.account_id, Number(line.debit) || 0, Number(line.credit) || 0, line.description || null).run();
    }
    return { id: journalEntryId, entry_no: entryNo };
}

export async function deleteJournalEntry(env, source_type, source_id) {
    // journal_lines cascade via FK ON DELETE CASCADE
    await env.DB.prepare(`DELETE FROM journal_entries WHERE source_type = ? AND source_id = ?`).bind(source_type, source_id).run();
}

export async function resolveBankGLAccountId(env, bankAccountId) {
    if (!bankAccountId) {
        const row = await env.DB.prepare(`SELECT account_id FROM bank_accounts ORDER BY id LIMIT 1`).first();
        if (!row) throw new Error('No bank accounts configured');
        return row.account_id;
    }
    const row = await env.DB.prepare(`SELECT account_id FROM bank_accounts WHERE id = ?`).bind(bankAccountId).first();
    if (!row) throw new Error('Unknown bank_account_id: ' + bankAccountId);
    return row.account_id;
}

export async function recalcInvoiceStatus(env, invoiceId) {
    const inv = await env.DB.prepare(
        `SELECT total, amount_paid, due_date FROM invoices WHERE id = ?`
    ).bind(invoiceId).first();
    if (!inv) return;

    let status = 'unpaid';
    const paid = Number(inv.amount_paid);
    const total = Number(inv.total);
    const today = new Date().toISOString().slice(0, 10);

    if (total > 0 && paid >= total) {
        status = 'paid';
    } else if (paid > 0) {
        status = 'partial';
    } else if (inv.due_date && inv.due_date < today) {
        status = 'overdue';
    }

    await env.DB.prepare(`UPDATE invoices SET status = ? WHERE id = ?`).bind(status, invoiceId).run();
}

export async function recalcBillStatus(env, billId) {
    const bill = await env.DB.prepare(
        `SELECT total, amount_paid, due_date FROM bills WHERE id = ?`
    ).bind(billId).first();
    if (!bill) return;

    let status = 'unpaid';
    const paid = Number(bill.amount_paid);
    const total = Number(bill.total);
    const today = new Date().toISOString().slice(0, 10);

    if (total > 0 && paid >= total) {
        status = 'paid';
    } else if (paid > 0) {
        status = 'partial';
    } else if (bill.due_date && bill.due_date < today) {
        status = 'overdue';
    }

    await env.DB.prepare(`UPDATE bills SET status = ? WHERE id = ?`).bind(status, billId).run();
}
