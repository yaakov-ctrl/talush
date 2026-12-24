// Sign up, sign in and the demo entrance. The demo asks for a name only: no email, no password.
import { el, pageHead, statusLine, busyWhile, loading, failure } from './dom.js';
import { session, backend, afterSignIn } from './session.js';

export async function drawAuth(ctx, mode) {
  ctx.root.replaceChildren(loading());
  let api;
  try { api = await backend(); } catch (e) { if (ctx.alive()) ctx.root.replaceChildren(failure(e, () => location.reload())); return; }
  if (!ctx.alive()) return;
  if (session.user) {
    ctx.root.replaceChildren(el('div', { class: 'auth' }, pageHead('Your account', session.user.name, `You are signed in as a ${session.user.role === 'maker' ? 'watchmaker' : 'client'}.`),
      el('a', { class: 'btn gold', href: session.user.role === 'maker' ? '#makers' : '#studio' }, 'Continue')));
    return;
  }
  const demo = api.mode === 'demo';
  const after = afterSignIn.peek();
  let role = after?.role ?? 'client';
  const joining = mode === 'join';
  const values = {};

  const draw = () => {
    const status = statusLine();
    const input = (name, label, attrs = {}) => el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, label),
      el('input', { name, value: attrs.type === 'password' ? false : values[name], oninput: (e) => { if (attrs.type !== 'password') values[name] = e.target.value; }, ...attrs }));
    const workshop = role === 'maker' && (demo || joining);
    const fields = demo
      ? [input('name', 'Your name', { required: true, maxlength: 60 }), workshop && input('workshop', 'Workshop name', { required: true, maxlength: 60 })]
      : [joining && input('name', 'Your name', { required: true, maxlength: 60, autocomplete: 'name' }),
        input('email', 'Email', { type: 'email', required: true, maxlength: 120, autocomplete: 'email' }),
        input('password', 'Password', { type: 'password', required: true, minlength: joining ? 8 : false, maxlength: 200, autocomplete: joining ? 'new-password' : 'current-password' }),
        workshop && input('workshop', 'Workshop name', { required: true, maxlength: 60 }),
        workshop && input('country', 'Country', { maxlength: 60 }),
        workshop && el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, 'About your workshop'), el('textarea', { name: 'bio', rows: 3, maxlength: 500, oninput: (e) => { values.bio = e.target.value; } }, values.bio ?? ''))];
    const submit = el('button', { class: 'btn gold wide' }, demo ? 'Enter the demo' : joining ? 'Create account' : 'Sign in');
    const form = el('form', {
      class: 'form auth-form', onsubmit: (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        busyWhile(submit, status, async () => {
          if (demo) {
            const body = { role, name: data.name.trim(), workshop: data.workshop?.trim() ?? '' };
            await api.login(body); // the demo creates the identity on first use
          } else if (joining) await api.register({ role, workshop: '', country: '', bio: '', ...data });
          else await api.login({ email: data.email, password: data.password });
          session.user = await api.me();
          if (!session.user) throw new Error('Sign-in did not complete. Please allow cookies and try again.');
          const back = after?.returnTo;
          afterSignIn.clear();
          const isMaker = session.user.role === 'maker';
          const fits = back && (isMaker ? ['makers', 'job', 'orders', 'workshop'].includes(back) : ['studio', 'dossier', 'designs', 'commissions', 'order'].includes(back));
          ctx.go(fits ? back : isMaker ? 'makers' : 'studio');
        });
      },
    }, fields, submit, status);

    ctx.root.replaceChildren(el('div', { class: 'auth' },
      pageHead(demo ? 'Demonstration' : 'Your account', demo ? 'Try the atelier' : joining ? 'Join the atelier' : 'Welcome back',
        demo ? null : after?.returnTo === 'dossier' ? 'Your design is kept while you sign in.' : null),
      demo && el('p', { class: 'auth-demo', role: 'note' }, 'Demo only. No password or email is asked for or stored. Everything stays in this browser and reaches no real watchmaker or client.'),
      demo && after?.returnTo === 'dossier' && el('p', { class: 'sub' }, 'Your design is kept while you sign in.'),
      el('div', { class: 'chips auth-roles', role: 'group', 'aria-label': 'Account type' }, [['client', 'I am a client'], ['maker', 'I am a watchmaker']].map(([value, label]) =>
        el('button', { type: 'button', class: 'chip lock', 'aria-pressed': String(role === value), onclick: () => { role = value; draw(); } }, label))),
      form,
      !demo && el('p', { class: 'auth-switch' }, joining ? 'Already have an account? ' : 'New here? ', el('a', { href: joining ? '#signin' : '#join' }, joining ? 'Sign in' : 'Create an account'))));
  };
  draw();
}
