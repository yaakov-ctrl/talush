// Sign up, sign in, Google sign-in, the demo entrance and "your details".
// The demo asks for a name only: no email, no password.
import { el, pageHead, statusLine, busyWhile, loading, failure } from './dom.js';
import { session, backend, afterSignIn } from './session.js';
import { countrySelect } from './makers.js';

const GSI = 'https://accounts.google.com/gsi/client';
let gsiReady = null;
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
    el('button', { type: 'button', class: 'quiet', onclick: () => ctx.signOut() }, 'Sign out')));
}

export async function drawAuth(ctx, mode) {
  ctx.root.replaceChildren(loading());
  let api;
  try { api = await backend(); } catch (e) { if (ctx.alive()) ctx.root.replaceChildren(failure(e, () => location.reload())); return; }
  if (!ctx.alive()) return;
  if (session.user) return drawAccount(ctx, api);

  const demo = api.mode === 'demo';
  const after = afterSignIn.peek();
  let role = after?.role ?? 'client';
  const joining = mode === 'join';
  const values = {};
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
    const fits = back && (isMaker ? ['makers', 'requests', 'job', 'orders', 'money', 'workshop'].includes(back) : ['studio', 'dossier', 'designs', 'commissions', 'order'].includes(back));
    ctx.go(fits ? back : isMaker ? 'makers' : 'studio');
  };

  const input = (name, label, attrs = {}) => el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, label),
    el('input', { name, value: attrs.type === 'password' ? false : values[name], oninput: (e) => { if (attrs.type !== 'password') values[name] = e.target.value; }, ...attrs }));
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
      if (e.status === 401) { google = null; notice = e.message; return draw(); } // expired or refused: start again with a fresh button
      throw e;
    }
    await arrive();
  }

  function googleButton() {
    const status = statusLine();
    const slot = el('div', { class: 'google-slot' }, el('p', { class: 'meta' }, 'Loading Google sign-in…'));
    (async () => {
      try {
        const [nonce] = await Promise.all([api.googleNonce(), loadGoogle()]);
        if (!ctx.alive() || !slot.isConnected) return;
        window.google.accounts.id.initialize({
          client_id: api.googleClientId, nonce, ux_mode: 'popup', auto_select: false,
          callback: (reply) => {
            if (!ctx.alive()) return;
            if (!reply?.credential) { status.textContent = 'Google did not complete the sign-in. Please try again.'; status.classList.add('form-status--error'); return; }
            google = { credential: reply.credential };
            busyWhile(null, status, () => withGoogle());
          },
        });
        slot.replaceChildren();
        window.google.accounts.id.renderButton(slot, { type: 'standard', theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'center', locale: 'en', width: Math.max(200, Math.min(400, Math.floor(slot.clientWidth) || 320)) });
        // Google's script can load and still fail to draw (a blocked dependency): never leave an empty box.
        setTimeout(() => { if (ctx.alive() && slot.isConnected && !slot.childElementCount) slot.replaceChildren(el('p', { class: 'form-status form-status--error' }, 'Google sign-in could not be shown in this browser. Please use your email and password.')); }, 4000);
      } catch (e) {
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
    if (google.message && !askRole) { status.textContent = google.message; if (/not correct/i.test(google.message)) status.classList.add('form-status--error'); }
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
    ctx.root.replaceChildren(el('div', { class: 'auth' },
      pageHead('Continue with Google', askRole ? 'One question before we begin' : 'Connect your existing account',
        askRole ? 'This Google account is new here. Tell us how you will use Trait. This cannot be changed later.'
          : 'An account with this email address already exists. Enter its password once to connect Google to it. After that, Google alone signs you in.'),
      askRole && roleChips(),
      askRole && role === 'maker' && el('p', { class: 'meta auth-verify' }, 'Trait approves each watchmaker account by hand before it can see commissions or send offers.'),
      form, cancel));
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

    ctx.root.replaceChildren(el('div', { class: 'auth' },
      pageHead(demo ? 'Demonstration' : 'Your account', demo ? 'Try Trait' : joining ? 'Join Trait' : 'Welcome back',
        demo ? null : after?.returnTo === 'dossier' ? 'Your design is kept while you sign in.' : null),
      demo && el('p', { class: 'auth-demo', role: 'note' }, 'Demo only. No password or email is asked for or stored. Everything stays in this browser and reaches no real watchmaker or client.'),
      demo && after?.returnTo === 'dossier' && el('p', { class: 'sub' }, 'Your design is kept while you sign in.'),
      (demo || joining) && roleChips(),
      !demo && joining && role === 'maker' && el('p', { class: 'meta auth-verify' }, 'Trait approves each watchmaker account by hand before it can see commissions or send offers.'),
      form,
      !demo && api.googleClientId && googleButton(),
      !demo && el('p', { class: 'auth-switch' }, joining ? 'Already have an account? ' : 'New here? ', el('a', { href: joining ? '#signin' : '#join' }, joining ? 'Sign in' : 'Create an account')),
      // The demo has no real Trait account, so anyone may look at what the owner sees.
      demo && el('p', { class: 'auth-switch' }, el('button', { type: 'button', class: 'quiet auth-owner', onclick: () => busyWhile(null, status, async () => { await api.login({ role: 'owner' }); await arrive(); }) }, 'See the owner’s page (demo)'))));
  };
  draw();
}
