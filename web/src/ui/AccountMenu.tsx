import { useEffect, useRef, useState } from 'preact/hooks';
import { CLIENT_ID, loadGis, type Auth } from '../data/auth';

export function AccountMenu({ auth }: { auth: Auth }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || auth.session || !CLIENT_ID || !btn.current) return;
    let live = true;
    loadGis().then(() => {
      if (!live || !btn.current || !window.google) return;
      window.google.accounts.id.initialize({ client_id: CLIENT_ID, callback: (r) => { auth.signIn(r.credential); setOpen(false); } });
      window.google.accounts.id.renderButton(btn.current, { theme: 'outline', size: 'medium', text: 'signin_with' });
    }).catch(() => {});
    return () => { live = false; };
  }, [open, auth]);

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
              <div ref={btn} />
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
