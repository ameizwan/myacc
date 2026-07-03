import { json, deleteJournalEntry } from '../../_utils.js';

export async function onRequestDelete(context) {
    const { env, params } = context;
    await deleteJournalEntry(env, 'expense', params.id);
    await env.DB.prepare(`DELETE FROM expenses WHERE id = ?`).bind(params.id).run();
    return json({ ok: true });
}
