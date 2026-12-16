import { useEffect, useRef } from 'preact/hooks';
import { CLIENT_ID, loadGis, type Auth } from '../data/auth';

/** Google's "Sign in with Google" button. */
export function GoogleButton({ auth, onDone }: { auth: Auth; onDone?: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!CLIENT_ID || !el.current) return;
    let live = true;
    loadGis().then(() => {
      if (!live || !el.current || !window.google) return;
      window.google.accounts.id.initialize({ client_id: CLIENT_ID, callback: (r) => { auth.signIn(r.credential); onDone?.(); }, auto_select: true });
      window.google.accounts.id.renderButton(el.current, { theme: 'outline', size: 'medium', text: 'signin_with' });
    }).catch(() => {});
    return () => { live = false; };
  }, [auth, onDone]);
  return <div ref={el} data-testid="google-button" />;
}

/** Shown where an edit button would be when nobody is signed in. */
export function SignInToEdit({ auth }: { auth: Auth }) {
  if (auth.status === 'owner' || auth.status === 'read-only' || !CLIENT_ID) return null;
  if (auth.status === 'checking') return <p class="muted small">Checking sign-in…</p>;
  return (
    <div class="sign-in-edit" data-testid="sign-in-to-edit">
      <span class="muted small">Sign in to edit this sandwich or add photos.</span>
      <GoogleButton auth={auth} />
    </div>
  );
}
