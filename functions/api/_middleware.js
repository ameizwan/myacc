import { getCurrentUser, unauthorized, forbidden } from '../_utils.js';

const PUBLIC_PATHS = ['/api/login', '/api/setup'];

// Customer-facing invoice links: gated by an unguessable per-invoice token
// in the URL rather than a login session, so these must bypass auth entirely.
function isPublicPath(pathname) {
    return PUBLIC_PATHS.includes(pathname) || pathname.startsWith('/api/public/');
}

// Requires admin for every method, including GET (other users' emails/roles are sensitive).
function isAdminOnlyAlways(pathname) {
    return pathname === '/api/users' || /^\/api\/users\/\d+$/.test(pathname);
}

// Requires admin only for mutating methods on structural/administrative resources.
// Sub-paths like .../register, .../reconcile are deliberately NOT matched here —
// those are routine bookkeeping, not structural changes.
function isAdminOnlyMutation(pathname, method) {
    if (method === 'GET' || method === 'HEAD') return false;
    if (pathname === '/api/settings') return true;
    if (pathname === '/api/accounts' || /^\/api\/accounts\/\d+$/.test(pathname)) return true;
    if (pathname === '/api/bank-accounts' || /^\/api\/bank-accounts\/\d+$/.test(pathname)) return true;
    if (pathname === '/api/journal' || /^\/api\/journal\/\d+$/.test(pathname)) return true;
    return false;
}

export async function onRequest(context) {
    const { request, env, next } = context;
    const url = new URL(request.url);

    if (isPublicPath(url.pathname)) {
        return next();
    }

    const user = await getCurrentUser(request, env);
    if (!user) {
        return unauthorized();
    }

    if (isAdminOnlyAlways(url.pathname) && user.role !== 'admin') {
        return forbidden('This action requires admin access');
    }
    if (user.role === 'viewer' && request.method !== 'GET' && request.method !== 'HEAD') {
        return forbidden('Viewers have read-only access');
    }
    if (user.role === 'staff' && isAdminOnlyMutation(url.pathname, request.method)) {
        return forbidden('This action requires admin access');
    }

    context.data.user = user;
    return next();
}
