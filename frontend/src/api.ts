export type User = { id: string; name: string; email: string; roles: string[] };
type Session = { user: User; csrfToken: string };
let csrfToken = '';
export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const baseHeaders: Record<string, string> = isForm ? {} : { 'Content-Type': 'application/json' };
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'same-origin',
    headers: {
      ...baseHeaders,
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      ...options.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(Array.isArray(body.message) ? body.message.join(' ') : body.message || 'Não foi possível concluir. Tente novamente.', response.status);
  return body;
}
export async function login(email: string, password: string) {
  const session = await api<Session>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  csrfToken = session.csrfToken;
  return session.user;
}
export async function restoreSession() {
  const session = await api<Session>('/auth/me');
  csrfToken = session.csrfToken;
  return session.user;
}
export function clearCsrfToken() {
  csrfToken = '';
}
export async function endSession() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch (err) {
    if (!(err instanceof ApiError && (err.status === 401 || err.status === 403))) {
      throw err;
    }
  } finally {
    csrfToken = '';
  }
}
