import { useState } from 'preact/hooks';
import { CLIENT_ID, type Auth } from '../data/auth';
import { GoogleButton } from './SignIn';

/** Whose log signed-out visitors see as the demo. */
export const OWNER_NAME: string = import.meta.env.VITE_OWNER_NAME ?? 'Nolan';
const HIDE_KEY = 'sandwich-log:demo-banner:hidden';

const session = (): Storage | undefined => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);

/**
 * Shown to signed-out visitors: the sandwiches on screen are the owner's log, shared as a demo,
 * and they can sign in with Google to start their own. Closing it hides it until the tab is closed.
 */
export function DemoBanner({ auth }: { auth: Auth }) {
  const [hidden, setHidden] = useState(() => session()?.getItem(HIDE_KEY) === '1');
  if (hidden || auth.status !== 'signed-out') return null;
  const hide = () => { session()?.setItem(HIDE_KEY, '1'); setHidden(true); };
  return (
    <aside class="demo-banner" role="note" aria-label="About this demo" data-testid="demo-banner">
      <div class="demo-text">
        <strong>You're looking at sample data:</strong> {OWNER_NAME}'s real Chicagoland sandwiches.{' '}
        {CLIENT_ID && <span>Sign in to start your own.</span>}
      </div>
      {CLIENT_ID && <div class="demo-signin"><GoogleButton auth={auth} /></div>}
      <button type="button" class="demo-close" aria-label="Hide this note" onClick={hide}>×</button>
    </aside>
  );
}
