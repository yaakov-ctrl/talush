// Verify a "Sign in with Google" ID token against Google's published keys, with node:crypto alone.
// Fails closed: anything unexpected is refused.
import { createPublicKey, verify } from 'node:crypto';
import * as market from '../public/js/market.js';

const { MarketError } = market;
const CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
const SKEW_S = 60;
const MIN_REFETCH_MS = 60_000;

export async function fetchGoogleKeys() {
  const res = await fetch(CERTS, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Google keys: HTTP ${res.status}`);
  const age = /max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1];
  return { keys: (await res.json()).keys, maxAge: age ? Number(age) : undefined };
}

const refused = () => new MarketError(401, 'Google sign-in could not be verified. Please try again.');

const decode = (part) => {
  try {
    const value = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    if (value && typeof value === 'object') return value;
  } catch { /* refused below */ }
  throw refused();
};

/**
 * @param {{clientId:string, fetchJwks?:() => Promise<{keys:object[], maxAge?:number}>}} options
 * `maxAge` is in seconds. Returns an async function: ID token -> claims.
 */
export function createGoogleVerifier({ clientId, fetchJwks = fetchGoogleKeys }) {
  let keys = new Map();
  let expires = 0;
  let fetched = 0;
  let pending = null;

  const refresh = () => {
    pending ??= (async () => {
      const { keys: list, maxAge = 3600 } = await fetchJwks();
      keys = new Map(list.filter((k) => k.kty === 'RSA' && typeof k.kid === 'string').map((k) => [k.kid, k]));
      fetched = Date.now();
      expires = fetched + Math.min(Math.max(maxAge, 60), 24 * 3600) * 1000;
    })().finally(() => { pending = null; });
    return pending;
  };

  async function keyFor(kid) {
    // An unknown key id may mean Google has rotated, but a forged one must not make us hammer Google.
    if (Date.now() >= expires || (!keys.has(kid) && Date.now() - fetched >= MIN_REFETCH_MS)) {
      try {
        await refresh();
      } catch (err) {
        console.error('Could not fetch Google keys:', err.message);
        throw new MarketError(503, 'Google sign-in is unavailable right now. Please try again.');
      }
    }
    return keys.get(kid);
  }

  return async function verifyIdToken(token) {
    if (typeof token !== 'string' || token.length > 4096) throw refused();
    const parts = token.split('.');
    if (parts.length !== 3 || !parts.every((p) => /^[A-Za-z0-9_-]+$/.test(p))) throw refused();
    const header = decode(parts[0]);
    // The algorithm is ours to choose, never the token's.
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.crit !== undefined) throw refused();
    const jwk = await keyFor(header.kid);
    if (!jwk) throw refused();
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    if (!verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'))) throw refused();

    const claims = decode(parts[1]);
    const now = Date.now() / 1000;
    if (!ISSUERS.includes(claims.iss) || claims.aud !== clientId) throw refused();
    if (!(typeof claims.exp === 'number' && claims.exp + SKEW_S > now)) throw refused();
    if (typeof claims.iat === 'number' && claims.iat > now + 5 * SKEW_S) throw refused();
    if (typeof claims.nbf === 'number' && claims.nbf > now + SKEW_S) throw refused();
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw refused();
    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    if (!verified || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw refused();
    return { sub: claims.sub, email, name: typeof claims.name === 'string' ? claims.name : '', nonce: claims.nonce };
  };
}
