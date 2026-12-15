// Checks that a request comes from a signed-in clinic admin.
//
// The browser sends the admin's Firebase ID token. The server has no admin credentials of its own,
// so it uses the token the same way the browser does: it asks Firebase who the token belongs to, then
// reads that person's admins/{email} document *as that person*. firestore.rules only allows that read
// for the signed-in user themselves, so a successful read proves the account is an admin.

// One flat shape (not a union): the project does not use strict TypeScript, which narrowing on `ok` needs.
export interface AdminCheck {
  ok: boolean;
  email: string;
  status: number;
  message: string;
}

const allowed = (email: string): AdminCheck => ({ ok: true, email, status: 200, message: '' });
const denied = (status: number, message: string): AdminCheck => ({ ok: false, email: '', status, message });

const emulators = () => process.env.VITE_USE_FIREBASE_EMULATORS === 'true';

export async function verifyAdmin(authorization: string | undefined): Promise<AdminCheck> {
  const token = /^Bearer (.+)$/i.exec(authorization ?? '')?.[1];
  if (!token) return denied(401, 'Sign in as an admin first.');

  const apiKey = process.env.VITE_FIREBASE_API_KEY;
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
  if (!apiKey || !projectId) return denied(503, 'Firebase is not set up on the server.');

  const identityBase = emulators() ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com';
  const lookup = await fetch(`${identityBase}/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: token }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!lookup.ok) return denied(401, 'Your sign-in has expired. Sign in again.');

  const user = ((await lookup.json()) as { users?: { email?: string; emailVerified?: boolean }[] }).users?.[0];
  if (!user?.email || !user.emailVerified) return denied(403, 'This account is not allowed to do that.');

  const firestoreBase = emulators() ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com';
  const adminDoc = await fetch(
    `${firestoreBase}/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/admins/${encodeURIComponent(user.email)}`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) },
  );
  if (adminDoc.status === 200) return allowed(user.email);
  return denied(403, 'This account is not allowed to do that.');
}
