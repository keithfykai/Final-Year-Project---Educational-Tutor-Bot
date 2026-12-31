import { getAuthClient } from '../../firebase/firebaseClient';

function backendBaseUrl() {
  // Set NEXT_PUBLIC_BACKEND_URL to the tutor backend. When it is empty, requests
  // go to this origin and next.config.ts proxies /llm to the Docker service.
  const url = process.env.NEXT_PUBLIC_BACKEND_URL?.trim();
  if (!url) return '';
  return url.replace(/\/+$/, '');
}

/** Calls the tutor backend as the signed-in user. The backend rejects requests without this token. */
export async function backendFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const auth = getAuthClient();
  await auth.authStateReady();
  if (!auth.currentUser) throw new BackendError('Please sign in again to continue.');

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${await auth.currentUser.getIdToken()}`);
  return fetch(`${backendBaseUrl()}${path}`, { ...init, headers });
}

/** Turns a failed backend call into something a student can act on. */
export function friendlyBackendError(err: unknown): string {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return 'That took too long, so the request was stopped. Please try again.';
  }
  if (err instanceof BackendError) return err.message;
  return 'Eduble can’t reach the tutor service right now. Check your connection and try again in a moment.';
}

export class BackendError extends Error {}

/** Builds an error from a non-2xx response, keeping the backend's own message for 4xx. */
export async function backendError(res: Response): Promise<BackendError> {
  const body = await res.text().catch(() => '');
  console.error(`[backend] ${res.status} ${res.url}`, body.slice(0, 500));
  if (res.status >= 500) {
    return new BackendError('The tutor service is unavailable right now. Please try again in a moment.');
  }
  try {
    const { error } = JSON.parse(body);
    if (typeof error === 'string' && error) return new BackendError(error);
  } catch { /* not JSON */ }
  return new BackendError(`The tutor service couldn’t handle that request (${res.status}).`);
}
