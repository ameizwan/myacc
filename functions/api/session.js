import { json } from '../_utils.js';

// If this file is reached, _middleware.js already verified the session
// and attached the user to context.data.user.
export async function onRequestGet(context) {
    return json({ user: context.data.user });
}
