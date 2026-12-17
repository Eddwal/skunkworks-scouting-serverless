import 'server-only';
import { headers, cookies } from 'next/headers';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '@/lib/firebase/firebase-admin';

/**
 * Verifies the caller of a Server Action is signed in.
 *
 * Reads the ID token from the Authorization header or, failing that, the
 * `firebaseAuthToken` cookie set by hooks/use-auth.tsx, and verifies it with
 * the Admin SDK. Accounts are admin-created only (sign-up is disabled in
 * Identity Platform), so a valid token means a team member.
 */
export async function requireSignedIn(): Promise<DecodedIdToken> {
  const headersList = await headers();
  const authHeader = headersList.get('Authorization') || '';
  let idToken = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : undefined;

  if (!idToken) {
    const cookieStore = await cookies();
    idToken = cookieStore.get('firebaseAuthToken')?.value;
  }

  if (!idToken) {
    throw new Error('Unauthorized');
  }

  try {
    return await adminAuth.verifyIdToken(idToken);
  } catch {
    throw new Error('Unauthorized');
  }
}
