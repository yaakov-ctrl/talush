// The one backend (server or browser demo), the signed-in user and where to return after signing in.
import { storage } from './dom.js';

export const session = { api: null, user: null };

export const ready = (async () => {
  try {
    const { createBackend } = await import('../api.js');
    session.api = await createBackend();
    session.user = await session.api.me();
  } catch (e) {
    console.error('Backend unavailable:', e);
  }
})();

export async function backend() {
  await ready;
  if (!session.api) throw new Error('Accounts are unavailable right now. Please reload the page.');
  return session.api;
}

export async function refreshUser() {
  await ready;
  if (session.api) try { session.user = await session.api.me(); } catch { /* keep what we know */ }
}

export const selection = {
  get: () => storage.get('atelier.selection', {}),
  set: (patch) => storage.set('atelier.selection', { ...selection.get(), ...patch }),
  clear: () => storage.set('atelier.selection', {}),
};

/** Ask for a sign-in and come back to `returnTo` afterwards. */
export function signIn(returnTo, role = 'client', mode = 'signin') {
  storage.set('atelier.after', { returnTo, role });
  location.hash = mode;
}
export const afterSignIn = {
  peek: () => storage.get('atelier.after', null),
  clear: () => storage.set('atelier.after', null),
};
