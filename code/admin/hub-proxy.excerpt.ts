// Excerpt: Nuxt server routes (BFF) between the browser and the Hub API.
// The session token lives in an httpOnly cookie, so page scripts never see it;
// state-changing calls need the x-admin-csrf header.

// --- server/api/hub/[...path].ts ---

/**
 * Proxy to the Hub API with the operator's session. State-changing requests must carry
 * `x-admin-csrf: 1`: a cross-site form or image cannot set custom headers, and the session
 * cookie is SameSite=Strict anyway (defence in depth).
 */
const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export default defineEventHandler(async (event) => {
  const path = getRouterParam(event, 'path') ?? '';
  if (
    !/^[A-Za-z0-9\-_/.]+$/.test(path) ||
    path.includes('..') ||
    path.startsWith('auth/')
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Bad path' });
  }
  const method = event.method.toUpperCase();
  if (WRITE.has(method) && getHeader(event, 'x-admin-csrf') !== '1') {
    throw createError({
      statusCode: 403,
      statusMessage: 'Missing CSRF header',
    });
  }
  const token = hubSessionToken(event);
  if (!token)
    throw createError({ statusCode: 401, statusMessage: 'Sign in required' });

  try {
    return await $fetch(hubUrl(`/${path}`), {
      method: method as 'GET',
      query: getQuery(event),
      body: WRITE.has(method) ? ((await readBody(event)) ?? {}) : undefined,
      headers: { authorization: `Bearer ${token}` },
    });
  } catch (error) {
    rethrowHubError(event, error);
  }
});

// --- server/utils/hub.ts ---

import type { H3Event } from 'h3';
import { FetchError } from 'ofetch';

/** The operator's Hub session token — httpOnly: page scripts never see it. */
export const SESSION_COOKIE = 'hub_admin_session';

export function hubUrl(path: string): string {
  return `${useRuntimeConfig().hubApiUrl.replace(/\/$/, '')}${path}`;
}

export function hubSessionToken(event: H3Event): string | undefined {
  return getCookie(event, SESSION_COOKIE);
}

export function setHubSession(
  event: H3Event,
  token: string,
  expiresAt: string,
) {
  setCookie(event, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: Boolean(useRuntimeConfig().cookieSecure),
    path: '/',
    expires: new Date(expiresAt),
  });
}

export function clearHubSession(event: H3Event) {
  deleteCookie(event, SESSION_COOKIE, { path: '/' });
}

/** Turns a Hub error into the same status for the browser (401 also ends the session). */
export function rethrowHubError(event: H3Event, error: unknown): never {
  if (error instanceof FetchError && error.response) {
    const status = error.response.status;
    if (status === 401) clearHubSession(event);
    const data = error.data as { message?: string | string[] } | undefined;
    const message = Array.isArray(data?.message)
      ? data.message.join('; ')
      : data?.message;
    throw createError({
      statusCode: status,
      statusMessage: message ?? error.response.statusText,
      data: error.data,
    });
  }
  throw createError({
    statusCode: 502,
    statusMessage: 'Hub API is unreachable',
  });
}
