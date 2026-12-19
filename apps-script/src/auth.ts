export interface TokenClaims {
  aud?: string;
  email?: string;
  email_verified?: string | boolean;
  exp?: string | number;
  iss?: string;
}

export interface AuthConfig {
  clientId: string;
  ownerEmails: string[];
  /** Any verified Google account may write (each to its own log): the Cloudflare Worker. */
  anyone?: boolean;
}

/**
 * Check a Google ID token's claims (fetched from Google's tokeninfo endpoint, which verifies the
 * signature). Only the owner's verified Google account may write (R29). Returns the email or throws.
 */
export function checkClaims(claims: TokenClaims | null, cfg: AuthConfig, nowSeconds: number): string {
  if (!cfg.clientId || (!cfg.anyone && !cfg.ownerEmails.length)) throw new AuthError('Server is missing CLIENT_ID or OWNER_EMAIL');
  if (!claims) throw new AuthError('Invalid sign-in token');
  if (claims.aud !== cfg.clientId) throw new AuthError('Token is for another app');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(String(claims.iss))) throw new AuthError('Token not issued by Google');
  if (!(Number(claims.exp) > nowSeconds)) throw new AuthError('Sign-in expired');
  if (!(claims.email_verified === true || claims.email_verified === 'true')) throw new AuthError('Email not verified');
  const email = String(claims.email ?? '').toLowerCase();
  if (!cfg.anyone && !cfg.ownerEmails.map((e) => e.toLowerCase()).includes(email)) throw new AuthError('This account is read-only');
  return email;
}

export class AuthError extends Error {
  readonly code = 'auth';
}
