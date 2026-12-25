// Sign up, sign in, Google sign-in, the demo entrance and "your details".
// The demo asks for a name only: no email, no password.
import { el, pageHead, statusLine, busyWhile, loading, failure } from './dom.js';
import { session, backend, afterSignIn } from './session.js';
import { countrySelect } from './makers.js';
import { currentVersion } from './studio.js';
import { ground, flatPhoto } from './tint.js';
import { renderTop } from '../render.js';
import { normalize } from '../engine.js';
import { svg, storage } from './dom.js';

const GSI = 'https://accounts.google.com/gsi/client';
let gsiReady = null;
// Google's button is set up once per visit: the page hands each new sign-in screen's answer to whichever screen is open.
const gsi = { started: false, nonce: null, at: 0, hear: null };
const NONCE_FRESH = 10 * 60_000;
/** Google's own sign-in script, added once by a script tag (the page's policy admits it only when Google is configured). */
function loadGoogle() {
  gsiReady ??= new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const tag = el('script', { src: GSI, async: true });
    tag.addEventListener('load', () => (window.google?.accounts?.id ? resolve() : reject(new Error('blocked'))));
    tag.addEventListener('error', () => reject(new Error('blocked')));
    document.head.append(tag);
  }).catch((e) => { gsiReady = null; throw e; });
  return gsiReady;
}

/**
 * Edit one's own name and, for watchmakers, the workshop details. Role, email and verification never change here.
 * @param {object} user the signed-in user
 * @param {() => void} saved called after a successful save (the page redraws itself)
 */
export function profileForm(user, saved) {
  const status = statusLine();
  const maker = user.role === 'maker';
  const field = (name, label, attrs = {}) => el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, label), el('input', { name, value: user[name] ?? '', ...attrs }));
  const submit = el('button', { class: 'btn primary wide' }, 'Save my details');
  return el('form', {
    class: 'form profile-form', onsubmit: (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      busyWhile(submit, status, async () => {
        const api = await backend();
        const body = { name: data.name.trim(), country: data.country, ...(maker && { workshop: data.workshop.trim(), bio: data.bio.trim() }) };
        if (!body.name) throw new Error('Please give your name.');
        const out = await api.updateProfile(body);
        session.user = out?.id ? out : (await api.me()) ?? session.user;
        saved?.();
      });
    },
  },
  field('name', 'Your name', { required: true, maxlength: 60, autocomplete: 'name' }),
  maker && field('workshop', 'Workshop name, shown on your offers', { required: true, maxlength: 60, autocomplete: 'organization' }),
  el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, maker ? 'Country of your workshop, shown on your offers' : 'Country, optional'), countrySelect({ value: user.country, required: maker })),
  maker && el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, 'About your workshop'),
    el('textarea', { name: 'bio', class: 'plain-text', rows: 4, maxlength: 500, placeholder: 'What you make, your training, the work you are proud of.' }, user.bio ?? '')),
  submit, status);
}

/** Signed in already: who you are, your details, and the way onwards. */
function drawAccount(ctx, api) {
  const u = session.user, maker = u.role === 'maker';
  if (u.role === 'owner') {
    ctx.root.replaceChildren(el('div', { class: 'auth auth--account' }, pageHead('Your account', u.name, 'You are signed in with Trait’s own account.'),
      el('div', { class: 'actions auth-next' }, el('a', { class: 'btn primary', href: '#owner' }, 'Open the owner page')),
      el('button', { type: 'button', class: 'quiet', onclick: () => ctx.signOut() }, 'Sign out')));
    return;
  }
  ctx.root.replaceChildren(el('div', { class: 'auth auth--account' },
    pageHead('Your account', u.name, `You are signed in as a ${maker ? 'watchmaker' : 'client'}${api.mode === 'demo' ? ' in the demo' : ''}.`),
    el('div', { class: 'actions auth-next' },
      el('a', { class: 'btn primary', href: maker ? '#makers' : '#studio' }, maker ? 'Open my workshop' : 'Open the studio'),
      !maker && el('a', { class: 'btn line', href: '#designs' }, 'My designs')),
    el('section', { class: 'profile-card' }, el('h3', {}, 'Your details'),
      u.email && el('p', { class: 'meta' }, `Signed in as ${u.email}. The address cannot be changed here.`),
      maker && el('p', { class: 'meta' }, api.mode === 'demo' ? 'Demo watchmaker: nobody is checked in the demo.' : u.verified ? 'Your workshop is verified.' : 'Your workshop is waiting to be verified by Trait.'),
      profileForm(u, () => ctx.go('signin'))),
    api.passwords && passwordCard(api),
    el('button', { type: 'button', class: 'quiet', onclick: () => ctx.signOut() }, 'Sign out')));
}

/** A password field with a Show / Hide switch beside it. */
function passwordField(name, label, attrs = {}) {
  const field = el('input', { name, type: 'password', maxlength: 200, ...attrs });
  const show = el('button', { type: 'button', class: 'quiet pass-show', 'aria-pressed': 'false', 'aria-label': `Show ${label.toLowerCase()}`, onclick: () => { const on = field.type === 'password'; field.type = on ? 'text' : 'password'; show.textContent = on ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', String(on)); } }, 'Show');
  return el('div', { class: 'wide pass-field' }, el('label', {}, el('span', { class: 'eyebrow' }, label), field), show);
}
/** Change the password while signed in. Every other device is signed out; this one stays in. */
function passwordCard(api) {
  const status = statusLine();
  const submit = el('button', { class: 'btn wide' }, 'Change password');
  const form = el('form', {
    class: 'form password-form', onsubmit: (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      busyWhile(submit, status, async () => {
        if (data.next.length < 8) throw new Error('The new password needs 8 characters or more.');
        session.user = await api.changePassword(data.current, data.next);
        form.reset();
        status.textContent = 'Password changed. Other devices were signed out.';
      });
    },
  },
  passwordField('current', 'Current password', { autocomplete: 'current-password' }),
  passwordField('next', 'New password, 8 characters or more', { required: true, minlength: 8, autocomplete: 'new-password' }),
  submit, status);
  return el('section', { class: 'profile-card' }, el('h3', {}, 'Password'),
    el('p', { class: 'meta' }, 'If you only ever signed in with Google, leave the current password empty to set one.'), form);
}

/** "Forgot password": ask for the link, or (arriving from the link) choose the new password. */
function drawReset(ctx, api, arrive) {
  const token = new URLSearchParams(location.search).get('reset');
  const status = statusLine();
  const back = el('p', { class: 'auth-switch' }, el('a', { class: 'quiet', href: '#signin' }, '← Back to sign in'));
  if (!api.passwords) { // the demo keeps no passwords
    ctx.root.replaceChildren(el('div', { class: 'auth auth--reset' }, pageHead('', 'No password to reset'), el('p', { class: 'sub' }, 'The demo asks for a name only: no password is kept.'), back));
    return;
  }
  if (token) {
    const submit = el('button', { class: 'btn primary wide' }, 'Save the new password and sign in');
    const form = el('form', {
      class: 'form auth-form', onsubmit: (e) => {
        e.preventDefault();
        const password = new FormData(form).get('password');
        busyWhile(submit, status, async () => {
          await api.resetPassword(token, password);
          history.replaceState(null, '', `${location.pathname}${location.hash}`); // the link works once: it leaves the address bar
          await arrive();
        });
      },
    }, passwordField('password', 'New password, 8 characters or more', { required: true, minlength: 8, autocomplete: 'new-password' }), submit, status);
    ctx.root.replaceChildren(el('div', { class: 'auth auth--reset' }, pageHead('', 'Choose a new password', 'After this you are signed in, and every other device is signed out.'), form,
      el('p', { class: 'auth-switch' }, el('a', { class: 'quiet', href: '#reset', onclick: () => history.replaceState(null, '', `${location.pathname}#reset`) }, 'Ask for a new link'))));
    form.querySelector('input').focus();
    return;
  }
  const email = el('input', { name: 'email', type: 'email', required: true, maxlength: 120, autocomplete: 'email' });
  const submit = el('button', { class: 'btn primary wide' }, 'Send me the link');
  const form = el('form', {
    class: 'form auth-form', onsubmit: (e) => {
      e.preventDefault();
      busyWhile(submit, status, async () => {
        await api.forgotPassword(email.value.trim());
        form.replaceChildren(el('p', { class: 'reset-sent wide', role: 'status' }, el('b', {}, 'Check your email.'), ` If ${email.value.trim()} has an account, a link to choose a new password is on its way. It works once, for one hour.`));
      });
    },
  }, el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, 'Email'), email), submit, status);
  ctx.root.replaceChildren(el('div', { class: 'auth auth--reset' }, pageHead('', 'Forgot your password?', 'Type the email address of your account. We send a link to choose a new one.'), form, back));
}

export async function drawAuth(ctx, mode) {
  ctx.root.replaceChildren(loading());
  let api;
  try { api = await backend(); } catch (e) { if (ctx.alive()) ctx.root.replaceChildren(failure(e, () => location.reload())); return; }
  if (!ctx.alive()) return;
  if (mode === 'reset' && (!session.user || new URLSearchParams(location.search).get('reset'))) return drawReset(ctx, api, async () => { session.user = await api.me(); afterSignIn.clear(); ctx.go(session.user?.role === 'maker' ? 'makers' : session.user?.role === 'owner' ? 'owner' : 'studio'); });
  if (session.user) return drawAccount(ctx, api);

  const demo = api.mode === 'demo';
  const after = afterSignIn.peek();
  let role = after?.role ?? 'client';
  const joining = mode === 'join';
  const values = {};
  // Arriving from "Sign in to save": the screen names the watch and shows it, so it is plain what is being kept.
  const watch = ['studio', 'dossier'].includes(after?.returnTo) && role === 'client' && !after?.fresh ? currentVersion() : null;
  // Arriving because a visitor began to change a watch, or typed a sentence to draw: the screen says what happens next.
  const changing = Boolean(after?.change) && !demo, words = changing && typeof after.words === 'string' ? after.words.trim() : '';
  const quoted = words && `“${words.length > 90 ? `${words.slice(0, 88).trimEnd()}…` : words}”`;
  const saving = Boolean(watch);
  /** The form beside a picture: the client's own watch when one is being saved, else a photograph and the three promises. */
  const framed = (inner) => {
    let show;
    if (saving) {
      const d = normalize(watch.design);
      show = ground(el('aside', { class: 'auth-show auth-show--own' }, svg(renderTop(d, { crop: true }), 'auth-show-art'),
        el('div', { class: 'auth-show-words' }, el('p', { class: 'auth-show-name' }, watch.name), el('p', { class: 'auth-show-line' }, changing ? 'It stays exactly as it is, and is kept in My designs.' : 'Kept in My designs the moment you are in. Nothing about it changes.'))), d);
    } else {
      const maker = role === 'maker', pic = flatPhoto(maker ? 'open-lantern' : 'dress');
      show = el('aside', { class: 'auth-show' }, el('img', { class: 'auth-show-photo', alt: '', width: pic.width, height: pic.height, decoding: 'async', sizes: '(max-width: 899px) 1px, 40vw', srcset: pic.srcset, src: pic.src }),
        el('ul', { class: 'auth-show-points' }, (maker ? ['Designs arrive checked and complete.', 'You name your price and finish.', 'Payments are held by Trait, then released to you.'] : ['Design anything.', 'Every part is checked.', 'Verified watchmakers build it.']).map((t) => el('li', {}, t))));
      show.style.setProperty('--tint', maker ? '#D9D4F5' : '#FFD6C2');
    }
    return el('div', { class: 'auth-wrap' }, show, inner);
  };
  let google = null; // {credential, ask:'role'|'password', message} while Google sign-in needs one more answer
  let notice = '';

  /** Signed in: go back to where the person was heading, if their role may see it. */
  const arrive = async () => {
    session.user = await api.me();
    if (!session.user) throw new Error('Sign-in did not complete. Please allow cookies and try again.');
    const back = after?.returnTo;
    afterSignIn.clear();
    const isMaker = session.user.role === 'maker';
    if (session.user.role === 'owner') return ctx.go('owner');
    const fits = back && (isMaker ? ['makers', 'requests', 'job', 'orders', 'money', 'workshop', 'mypage'].includes(back) : ['studio', 'dossier', 'designs', 'watch', 'commissions', 'order', 'watchmakers', 'inspiration'].includes(back));
    // Signed in with the other kind of account than the door they came through: say so once, on the page they land on.
    if (after?.role === 'maker' && !isMaker) storage.set('atelier.flash', 'You are signed in with a client account, so you are in the studio. Watchmaker pages need a watchmaker account.');
    else if (back && !fits && isMaker) storage.set('atelier.flash', 'You are signed in with a watchmaker account, so you are in your workshop. The studio saves designs for client accounts.');
    ctx.go(fits ? back : isMaker ? 'makers' : 'studio');
  };

  const input = (name, label, attrs = {}) => {
    const field = el('input', { name, value: attrs.type === 'password' ? false : values[name], oninput: (e) => { if (attrs.type !== 'password') values[name] = e.target.value; }, ...attrs });
    if (attrs.type !== 'password') return el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, label), field);
    // a password can be shown while it is typed
    const show = el('button', { type: 'button', class: 'quiet pass-show', 'aria-pressed': 'false', 'aria-label': 'Show the password', onclick: () => { const on = field.type === 'password'; field.type = on ? 'text' : 'password'; show.textContent = on ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', String(on)); } }, 'Show');
    return el('div', { class: 'wide pass-field' }, el('label', {}, el('span', { class: 'eyebrow' }, label), field), show);
  };
  const roleChips = () => el('div', { class: 'chips auth-roles', role: 'group', 'aria-label': 'Account type' }, [['client', 'I am a client'], ['maker', 'I am a watchmaker']].map(([value, label]) =>
    el('button', { type: 'button', class: 'chip lock', 'aria-pressed': String(role === value), onclick: () => { role = value; draw(); } }, label)));
  const countryField = () => el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, 'Country of your workshop'), countrySelect({ value: values.country, required: true, onchange: (e) => { values.country = e.target.value; } }));
  const workshopFields = () => [input('workshop', 'Workshop name', { required: true, maxlength: 60 }), countryField(),
    el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, 'About your workshop'), el('textarea', { name: 'bio', class: 'plain-text', rows: 3, maxlength: 500, oninput: (e) => { values.bio = e.target.value; } }, values.bio ?? ''))];

  // ---------- Google ----------
  /** Send the Google credential; the server may ask for a role (first visit) or a password (an account with this email exists). */
  async function withGoogle(extra = {}) {
    try {
      await api.loginWithGoogle({ credential: google.credential, ...extra });
    } catch (e) {
      if (e.code === 'role_required') { google = { ...google, ask: 'role', message: '' }; return draw(); }
      if (e.code === 'password_required') { google = { ...google, ask: 'password', message: e.message }; return draw(); }
      if (e.status === 401) { google = null; gsi.nonce = null; notice = e.message; return draw(); } // expired or refused: start again with a fresh button
      throw e;
    }
    await arrive();
  }

  function googleButton() {
    const status = statusLine();
    const slot = el('div', { class: 'google-slot' }, el('p', { class: 'meta google-wait' }, 'Loading Google sign-in…'));
    (async () => {
      try {
        if (!gsi.nonce || Date.now() - gsi.at > NONCE_FRESH) { gsi.nonce = api.googleNonce(); gsi.at = Date.now(); gsi.started = false; }
        const [nonce] = await Promise.all([gsi.nonce, loadGoogle()]);
        if (!ctx.alive() || !slot.isConnected) return;
        gsi.hear = (reply) => {
          if (!ctx.alive()) return;
          if (!reply?.credential) { status.textContent = 'Google did not complete the sign-in. Please try again.'; status.classList.add('form-status--error'); return; }
          google = { credential: reply.credential };
          // Joining, the kind of account was already chosen above the button: it is not asked a second time.
          const known = joining && (role === 'client' || (values.workshop?.trim() && values.country));
          busyWhile(null, status, () => withGoogle(known ? { role, name: (values.name ?? '').trim(), workshop: (values.workshop ?? '').trim(), country: values.country ?? '', bio: (values.bio ?? '').trim() } : {}));
        };
        if (!gsi.started) { // once per visit (and per nonce): Google warns when it is set up again
          window.google.accounts.id.initialize({ client_id: api.googleClientId, nonce, ux_mode: 'popup', auto_select: false, callback: (reply) => gsi.hear?.(reply) });
          gsi.started = true;
        }
        // The button is drawn into its own box, so "Loading" stays in view until Google has really drawn it.
        const target = el('div', { class: 'google-target' });
        slot.append(target);
        const drawn = new MutationObserver(() => { if (target.childElementCount) { drawn.disconnect(); slot.querySelector('.google-wait')?.remove(); } });
        drawn.observe(target, { childList: true, subtree: true });
        // Google's light pill on both themes: it reads on the dark page and sits with the site's own pill buttons on the light one.
        window.google.accounts.id.renderButton(target, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'center', locale: 'en', width: Math.max(200, Math.min(400, Math.floor(slot.clientWidth) || 320)) });
        // Google's script can load and still fail to draw (a blocked dependency): never leave an empty box.
        setTimeout(() => { drawn.disconnect(); if (ctx.alive() && slot.isConnected && !target.childElementCount) slot.replaceChildren(el('p', { class: 'form-status form-status--error' }, 'Google sign-in could not be shown in this browser. Please use your email and password.')); }, 4000);
      } catch (e) {
        gsi.nonce = null; // asked for again next time
        if (!ctx.alive()) return;
        slot.replaceChildren(el('p', { class: 'form-status form-status--error' }, e.message === 'blocked'
          ? 'Google sign-in could not be loaded in this browser. Please use your email and password.'
          : e.message || 'Google sign-in is unavailable right now. Please use your email and password.'));
      }
    })();
    return el('div', { class: 'google-signin' },
      el('p', { class: 'auth-or' }, el('span', {}, 'or')),
      el('div', { class: 'google-box', 'aria-label': 'Continue with Google' }, slot),
      el('p', { class: 'meta' }, 'Continue with Google uses your Gmail or Google account. Only your name and email address are read.'),
      status);
  }

  /** Google knows who this is; one more answer is needed before an account is made or joined. */
  function drawGoogleStep() {
    const status = statusLine();
    const askRole = google.ask === 'role';
    const submit = el('button', { class: 'btn primary wide' }, askRole ? 'Create my account' : 'Connect Google and sign in');
    const cancel = el('button', { type: 'button', class: 'quiet', onclick: () => { google = null; draw(); } }, 'Cancel and go back');
    if (google.message && !askRole && /not correct/i.test(google.message)) { status.textContent = google.message; status.classList.add('form-status--error'); } // the page already says why a password is asked for
    const form = el('form', {
      class: 'form auth-form', onsubmit: (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        busyWhile(submit, status, () => withGoogle(askRole
          ? { role, name: (data.name ?? '').trim(), workshop: (data.workshop ?? '').trim(), country: (data.country ?? '').trim(), bio: (data.bio ?? '').trim() }
          : { password: data.password }));
      },
    },
    askRole ? [input('name', 'Your name (leave empty to use your Google name)', { maxlength: 60, autocomplete: 'name' }), ...(role === 'maker' ? workshopFields() : [])]
      : input('password', 'Password of your existing account', { type: 'password', required: true, maxlength: 200, autocomplete: 'current-password' }),
    submit, status);
    ctx.root.replaceChildren(framed(el('div', { class: 'auth' },
      pageHead('Continue with Google', askRole ? 'One question before we begin' : 'Connect your existing account',
        askRole ? 'This Google account is new here. Tell us how you will use Trait. This cannot be changed later.'
          : 'An account with this email address already exists. Enter its password once to connect Google to it. After that, Google alone signs you in.'),
      askRole && !saving && !changing && roleChips(),
      askRole && role === 'maker' && el('p', { class: 'meta auth-verify' }, 'Trait approves each watchmaker account by hand before it can see commissions or send offers.'),
      form, cancel)));
  }

  // ---------- email and password, or the demo ----------
  const draw = () => {
    if (google?.ask) return drawGoogleStep();
    const status = statusLine();
    if (notice) { status.textContent = notice; status.classList.add('form-status--error'); notice = ''; }
    const workshop = role === 'maker' && (demo || joining);
    const fields = demo
      ? [input('name', 'Your name', { required: true, maxlength: 60 }), workshop && input('workshop', 'Workshop name', { required: true, maxlength: 60 }), workshop && countryField()]
      : [joining && input('name', 'Your name', { required: true, maxlength: 60, autocomplete: 'name' }),
        input('email', 'Email', { type: 'email', required: true, maxlength: 120, autocomplete: 'email' }),
        input('password', joining ? 'Password, 8 characters or more' : 'Password', { type: 'password', required: true, minlength: joining ? 8 : false, maxlength: 200, autocomplete: joining ? 'new-password' : 'current-password' }),
        ...(workshop ? workshopFields() : [])];
    const submit = el('button', { class: 'btn primary wide' }, demo ? 'Enter the demo' : joining ? 'Create account' : 'Sign in');
    const form = el('form', {
      class: 'form auth-form', onsubmit: (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        busyWhile(submit, status, async () => {
          if (demo) {
            const body = { role, name: data.name.trim(), workshop: data.workshop?.trim() ?? '', country: data.country ?? '' };
            await api.login(body); // the demo creates the identity on first use
          } else if (joining) await api.register({ role, workshop: '', country: '', bio: '', ...data });
          else await api.login({ email: data.email, password: data.password });
          await arrive();
        });
      },
    }, fields, submit, status);

    const makerDoor = after?.role === 'maker' && !joining;
    const title = changing ? (saving ? `Make “${watch.name}” yours` : 'Your watch is one step away') : saving ? `Save “${watch.name}”` : demo ? 'Try Trait' : makerDoor ? 'Watchmaker sign in' : joining ? (role === 'maker' ? 'Join as a watchmaker' : 'Join Trait') : 'Welcome back';
    const sub = demo ? (saving ? 'Enter a name to keep it in this browser.' : null)
      : changing ? `${joining ? 'Create a free account' : 'Sign in'} to ${saving ? 'change it' : 'draw it'}. ${quoted ? `We ${saving ? 'apply' : 'draw'} ${quoted} the moment you are in.` : saving ? 'It opens exactly as you left it.' : ''} Looking around stays free.`.replace(/\s+/g, ' ')
      : saving ? `${joining ? 'Create a free account' : 'Sign in'} to keep it. Your watch stays exactly as it is.`
        : makerDoor ? 'For workshops that build watches for Trait’s clients. Designing a watch yourself? Sign in here too.'
          : after?.returnTo === 'dossier' ? 'Your design is kept while you sign in.' : null;
    ctx.root.replaceChildren(framed(el('div', { class: 'auth' },
      pageHead('', title, sub),
      // one screen, two doors: a first-time visitor creates an account, a returning one signs in
      !demo && el('div', { class: 'auth-tabs', role: 'group', 'aria-label': 'Create an account or sign in' },
        el('a', { class: 'auth-tab', href: '#join', 'aria-current': joining ? 'page' : false }, 'Create account'),
        el('a', { class: 'auth-tab', href: '#signin', 'aria-current': joining ? false : 'page' }, 'Sign in')),
      demo && el('p', { class: 'auth-demo', role: 'note' }, 'Demo only. No password or email is asked for or stored. Everything stays in this browser and reaches no real watchmaker or client.'),
      (demo || joining) && !saving && !changing && roleChips(),
      !demo && joining && role === 'maker' && el('p', { class: 'meta auth-verify' }, 'Trait approves each watchmaker account by hand before it can see commissions or send offers.'),
      form,
      !demo && !joining && el('p', { class: 'auth-forgot' }, el('a', { class: 'quiet', href: '#reset' }, 'Forgot password?')),
      !demo && api.googleClientId && googleButton(),
      !demo && !api.googleClientId && el('p', { class: 'meta google-off' }, 'Sign-in with Google is not switched on for this site yet. Use your email and a password for now.'),
      // The demo has no real Trait account, so anyone may look at what the owner sees.
      demo && el('p', { class: 'auth-switch' }, el('button', { type: 'button', class: 'quiet auth-owner', onclick: () => busyWhile(null, status, async () => { await api.login({ role: 'owner' }); await arrive(); }) }, 'See the owner’s page (demo)')))));
  };
  draw();
}
