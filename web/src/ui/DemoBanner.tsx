import { useState } from 'preact/hooks';
import { CLIENT_ID, type Auth } from '../data/auth';
import { GoogleButton } from './SignIn';

/** Whose log signed-out visitors see as the demo. */
export const OWNER_NAME: string = import.meta.env.VITE_OWNER_NAME ?? 'Nolan';
const HIDE_KEY = 'sandwich-log:demo-banner:hidden';

const session = (): Storage | undefined => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);

/**
 * Shown to anyone who isn't the owner: the sandwiches on screen are the owner's log, shared as a demo,
 * and they can sign in with Google to start their own. Closing it hides it until the tab is closed.
 */
export function DemoBanner({ auth }: { auth: Auth }) {
  const [hidden, setHidden] = useState(() => session()?.getItem(HIDE_KEY) === '1');
  if (hidden || auth.status === 'owner' || auth.status === 'checking') return null;
  const hide = () => { session()?.setItem(HIDE_KEY, '1'); setHidden(true); };
  const signedIn = auth.status === 'read-only';
  return (
    <aside class="demo-banner" role="note" aria-label="About this demo" data-testid="demo-banner">
      <div class="demo-text">
        <strong>You're looking at demo data.</strong>{' '}
        These are {OWNER_NAME}'s real Chicagoland sandwiches, shared so you can try the map, filters and rankings.{' '}
        {signedIn
          ? <span>You're signed in as {auth.session?.email}. Starting your own sandwich center is coming soon.</span>
          : CLIENT_ID ? <span>Sign in with Google to start your own sandwich center.</span> : null}
      </div>
      {!signedIn && CLIENT_ID && <div class="demo-signin"><GoogleButton auth={auth} /></div>}
      <button type="button" class="demo-close" aria-label="Hide this note" onClick={hide}>×</button>
    </aside>
  );
}
