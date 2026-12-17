import 'server-only';
import { headers, cookies } from 'next/headers';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '@/lib/firebase/firebase-admin';

/**
 * The signed-in team member making this request, or null. Never throws, so a
 * page can decide what a signed-out visitor sees.
 *
 * Reads the ID token from the Authorization header or, failing that, the
 * `firebaseAuthToken` cookie set by hooks/use-auth.tsx, and verifies it with
 * the Admin SDK. Accounts are admin-created only (sign-up is disabled in
 * Identity Platform), so a valid token means a team member.
 *
 * Call it outside `unstable_cache`: cookies can't be read inside one.
 */
export async function getMember(): Promise<DecodedIdToken | null> {
  const authHeader = (await headers()).get('Authorization') || '';
  const idToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length)
    : (await cookies()).get('firebaseAuthToken')?.value;
  if (!idToken) return null;

  try {
    return await adminAuth.verifyIdToken(idToken);
  } catch {
    return null;
  }
}

/** Verifies the caller of a Server Action is signed in. */
export async function requireSignedIn(): Promise<DecodedIdToken> {
  const member = await getMember();
  if (!member) throw new Error('Unauthorized');
  return member;
}
