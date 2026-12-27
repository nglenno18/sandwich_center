import { useLayoutEffect, useRef } from 'preact/hooks';
import { CLIENT_ID, type Auth } from '../data/auth';
import { GoogleButton } from './SignIn';
import { href } from './route';

export function AccountMenu({ auth, onClose }: { auth: Auth; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog ref={dialog} class="account-menu" aria-labelledby="profile-title" onCancel={onClose}>
      <div class="page-head">
        <h2 id="profile-title">Profile</h2>
        <button type="button" class="shop-card-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {auth.session ? (
        <>
          <p class="muted">Signed in as {auth.session.email}</p>
          {auth.status === 'member' && <p>This is your own Sandwich Station. Only you can add to it.</p>}
          {(auth.status === 'owner' || auth.status === 'member') && (
            <p><a href={href({ name: 'review' })} onClick={onClose}>Review</a></p>
          )}
          <button type="button" class="link" onClick={() => { auth.signOut(); onClose(); }}>Sign out</button>
        </>
      ) : CLIENT_ID ? (
        <>
          <p class="muted">Sign in with Google to start your own Sandwich Station.</p>
          <GoogleButton auth={auth} onDone={onClose} />
        </>
      ) : (
        <p class="muted">Sign-in is not set up yet (VITE_GOOGLE_CLIENT_ID).</p>
      )}
      {auth.error && auth.status !== 'owner' && <p class="error">{auth.error}</p>}
    </dialog>
  );
}
