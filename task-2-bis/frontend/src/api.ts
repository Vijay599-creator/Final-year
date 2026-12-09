export type Role = 'BENEFICIARY' | 'OPERATOR' | 'CSC' | 'ISA' | 'SHA' | 'AGENCY';
export type Method = 'PASSWORD' | 'MOBILE_OTP' | 'IDENTITY_OTP';
export type User = { accountId: number; name: string; role: Role; secureTrust?: boolean };
export type Session = { csrfToken: string; user: User | null; assignedRoles: Role[] };
export type SharedCard = { reference: string; name: string; issuedAt: string; expiresAt: string };
export type Challenge<T extends string = Method> = {
  challengeId: string;
  methods: T[];
  method: T;
  captcha: string;
  demoCode: string | null;
  expiresAt: string;
};

export const unified = import.meta.env.VITE_UNIFIED_PORTAL === 'true';

export function apiPath(path: string): string {
  return (unified ? '/bis/' : import.meta.env.BASE_URL) + 'api' + path;
}

async function request(path: string, csrfToken?: string, data?: unknown): Promise<Response> {
  const multipart = data instanceof FormData;
  const response = await fetch(apiPath(path), {
    method: data === undefined ? 'GET' : 'POST',
    headers: data === undefined ? undefined : {
      ...(multipart ? {} : { 'Content-Type': 'application/json' }), 'X-CSRF-TOKEN': csrfToken ?? '',
    },
    body: multipart ? data : data === undefined ? undefined : JSON.stringify(data),
    cache: 'no-store',
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.message || 'The demo API could not complete this request.');
  }
  return response;
}

export async function api<T>(path: string, csrfToken?: string, data?: unknown): Promise<T> {
  const response = await request(path, csrfToken, data);
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

export async function cardPdf(path: string, csrfToken: string, proof: unknown): Promise<Blob> {
  const response = await request(path, csrfToken, proof);
  if (response.headers.get('Content-Type') !== 'application/pdf') {
    throw new Error('The demo card PDF is unavailable.');
  }
  return response.blob();
}

export async function sharedCard(token: string, signal: AbortSignal): Promise<SharedCard> {
  const response = await fetch(apiPath('/shared-card'), {
    headers: { 'X-Demo-Card-Share': token }, cache: 'no-store', credentials: 'omit', signal,
  });
  if (!response.ok) throw new Error('This demo card link is unavailable.');
  return response.json() as Promise<SharedCard>;
}
