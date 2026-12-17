import { RenewSignIn } from '@/components/renew-sign-in';
import { SIGNED_OUT_MARKER } from '@/lib/offline/page-cache';

/**
 * What a server-rendered page returns instead of its data when getMember() is null.
 *
 * Next's unauthorized() doesn't fit here: the layout is already streaming, so the
 * status stays 200, and its error boundary ignores router.refresh().
 */
export function SignedOutPage() {
  return (
    // Twice, because Next can split the page's text at any point, and one split
    // can only break one of them.
    <div data-page={`${SIGNED_OUT_MARKER} ${SIGNED_OUT_MARKER}`}>
      <RenewSignIn />
    </div>
  );
}
