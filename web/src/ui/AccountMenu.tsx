import { useCallback, useState } from 'preact/hooks';
import { CLIENT_ID, type Auth } from '../data/auth';
import { GoogleButton } from './SignIn';

export function AccountMenu({ auth }: { auth: Auth }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <div class="account">
      <button type="button" class={`account-btn${auth.session ? ' account-btn-in' : ''}`} aria-expanded={open} aria-label="Account"
        title={auth.session ? `Signed in as ${auth.session.email}` : 'Sign in'} onClick={() => setOpen(!open)} data-testid="account-btn">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
          <circle cx="12" cy="8.5" r="3.8" />
          <path d="M4.5 20c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
        </svg>
      </button>
      {open && (
        <div class="account-menu" role="dialog" aria-label="Account">
          {auth.session ? (
            <>
              <p class="muted">Signed in as {auth.session.email}</p>
              {auth.status === 'read-only' && <p>You're browsing the demo log. Your own sandwich center is coming soon.</p>}
              <button type="button" class="link" onClick={() => { auth.signOut(); setOpen(false); }}>Sign out</button>
            </>
          ) : CLIENT_ID ? (
            <>
              <p class="muted">Sign in with Google to start your own sandwich center.</p>
              <GoogleButton auth={auth} onDone={close} />
            </>
          ) : (
            <p class="muted">Sign-in is not set up yet (VITE_GOOGLE_CLIENT_ID).</p>
          )}
          {auth.error && auth.status !== 'owner' && <p class="error">{auth.error}</p>}
        </div>
      )}
    </div>
  );
}
