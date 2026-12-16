import { useCallback, useState } from 'preact/hooks';
import { CLIENT_ID, type Auth } from '../data/auth';
import { GoogleButton } from './SignIn';

export function AccountMenu({ auth }: { auth: Auth }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <div class="account">
      <button type="button" class="account-btn" aria-expanded={open} aria-label="Account" onClick={() => setOpen(!open)}>
        {auth.status === 'owner' ? '✎' : '👤'}
      </button>
      {open && (
        <div class="account-menu" role="dialog" aria-label="Account">
          {auth.session ? (
            <>
              <p class="muted">Signed in as {auth.session.email}</p>
              {auth.status === 'read-only' && <p>This account can browse only.</p>}
              <button type="button" class="link" onClick={() => { auth.signOut(); setOpen(false); }}>Sign out</button>
            </>
          ) : CLIENT_ID ? (
            <>
              <p class="muted">Only the log's owner can add sandwiches.</p>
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
