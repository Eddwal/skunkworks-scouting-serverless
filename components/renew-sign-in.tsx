'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { useOnline } from '@/hooks/use-online';

const ACTION = 'h-11 px-4 text-base';

function Notice({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div role="status" className="flex min-h-[50vh] flex-col items-center justify-center gap-6 px-4 text-center">
      <h1 className="text-3xl font-bold">{title}</h1>
      {children && <p className="text-lg text-muted-foreground">{children}</p>}
      {actions && <div className="flex flex-wrap justify-center gap-3">{actions}</div>}
    </div>
  );
}

// A plain link: a full page load is served from the device.
const matchScoutLink = (
  <a href="/match-scout" className={buttonVariants({ variant: 'outline', className: ACTION })}>
    Match Scout &amp; saved QR codes
  </a>
);

/**
 * Shown when the server got no valid sign-in. That is usually an ID token older than
 * an hour on a tablet that is still signed in, so it gets a new one and loads the page
 * again: once by itself, then only when asked. It never sends anyone to /login.
 */
export function RenewSignIn() {
  const { user, renewSignIn, signOut } = useAuth();
  const online = useOnline();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [status, setStatus] = useState<'renewing' | 'failed' | 'rejected'>('renewing');
  const tried = useRef(false);

  const renew = useCallback(async () => {
    try {
      await renewSignIn();
    } catch {
      setStatus('failed');
      return;
    }
    startTransition(() => {
      router.refresh();
      // Arrives with the new page, so it only shows if that is still this one.
      setStatus('rejected');
    });
  }, [renewSignIn, router]);

  useEffect(() => {
    if (!user || !online || tried.current) return;
    tried.current = true;
    void renew();
  }, [user, online, renew]);

  if (!online) {
    return (
      <Notice title="This page needs internet" actions={matchScoutLink}>
        You can still scout matches and open saved QR codes.
      </Notice>
    );
  }

  if (!user) {
    return (
      <Notice
        title="Sign in to see this page"
        actions={
          <a href="/login" className={buttonVariants({ className: ACTION })}>
            Sign in
          </a>
        }
      />
    );
  }

  if (status === 'renewing') return <Notice title="Refreshing sign-in…" />;

  if (status === 'failed') {
    return (
      <Notice
        title="Couldn't refresh your sign-in"
        actions={
          <>
            <Button
              className={ACTION}
              onClick={() => {
                setStatus('renewing');
                void renew();
              }}
            >
              Try again
            </Button>
            {matchScoutLink}
          </>
        }
      >
        You are still signed in on this device. Check the Wi-Fi, then try again.
      </Notice>
    );
  }

  return (
    <Notice
      title="Please sign in again"
      actions={
        // Signing out first: /login sends anyone who is signed in to the dashboard.
        <Button className={ACTION} onClick={() => void signOut()}>
          Sign in again
        </Button>
      }
    >
      The server did not accept this device&apos;s sign-in.
    </Notice>
  );
}
