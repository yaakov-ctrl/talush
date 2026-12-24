// Routing and role-aware navigation. Each flow lives in ./ui/.
import { $, el, storage, loading } from './ui/dom.js';
import { session, ready, refreshUser, selection, signIn, afterSignIn } from './ui/session.js';
import { initStudio, drawStudio, drawInspiration, leaveStudio, forgetPhotos, resetJourney, syncDesigns, journey, save } from './ui/studio.js';
import { drawDossier } from './ui/dossier.js';
import { drawAuth } from './ui/auth.js';
import { drawDesigns } from './ui/designs.js';
import { drawCommissions, drawOrder } from './ui/orders.js';
import { drawMakerWelcome, drawOpen, drawOrders, drawJob, drawWorkshop } from './ui/maker.js';

// `role` marks views that need a signed-in user of that kind.
const PAGES = {
  dossier: { draw: drawDossier },
  inspiration: { draw: drawInspiration },
  signin: { draw: (ctx) => drawAuth(ctx, 'signin') },
  join: { draw: (ctx) => drawAuth(ctx, 'join') },
  designs: { role: 'client', draw: drawDesigns },
  commissions: { role: 'client', draw: drawCommissions },
  order: { role: 'client', draw: drawOrder },
  makers: { draw: (ctx) => (session.user?.role === 'maker' ? drawOpen(ctx) : drawMakerWelcome(ctx)) },
  job: { role: 'maker', draw: drawJob },
  orders: { role: 'maker', draw: drawOrders },
  workshop: { role: 'maker', draw: drawWorkshop },
};
const PARENT = { order: 'commissions', job: 'makers', join: 'signin' };

let visit = 0, leaving = [], synced = null;

/** A client's designs made before signing in join their catalogue as soon as they are signed in, without pressing save. */
function syncOnce() {
  const user = session.user;
  if (user?.role !== 'client' || synced === user.id) return;
  synced = user.id;
  syncDesigns().catch((e) => { synced = null; console.error('Not saved yet:', e.message); });
}

function drawNav(view) {
  const user = session.user;
  const links = user?.role === 'maker'
    ? [['makers', 'Commissions'], ['orders', 'My orders'], ['workshop', 'Workshop']]
    : user ? [['studio', 'Studio'], ['designs', 'My designs'], ['commissions', 'Commissions']]
      : [['studio', 'Studio'], ['commissions', 'Commissions'], ['makers', 'For makers'], ['signin', 'Sign in']];
  $('nav').replaceChildren(...links.map(([hash, label]) => el('a', { href: `#${hash}`, class: hash === 'signin' ? 'nav-cta' : false, 'aria-current': (PARENT[view] ?? view) === hash ? 'page' : false }, label)),
    ...(user ? [el('a', { class: 'nav-user', href: '#signin', title: 'Your account and details', 'aria-current': view === 'signin' ? 'page' : false }, user.name), el('button', { type: 'button', class: 'quiet nav-signout', onclick: signOut }, 'Sign out')] : []));
}

async function signOut() {
  try { await session.api.logout(); } catch (e) { console.error(e); }
  session.user = null;
  synced = null;
  selection.clear();
  afterSignIn.clear();
  forgetPhotos();
  clearChat();
  storage.set('atelier.journey', { ...storage.get('atelier.journey', {}), notes: '' });
  go('home');
}

/** The conversation is private: it goes with the account. Kept drawings and locks stay. */
function clearChat() {
  const { at, locks } = journey;
  resetJourney(); // also stops a reply still being drawn
  Object.assign(journey, { at, locks });
  save();
  $('brief').value = '';
  drawStudio();
}

function drawNotice() {
  const api = session.api;
  let note = '';
  if (!api) note = 'Accounts are unavailable right now. You can still design.';
  else if (api.mode === 'demo') note = 'Demo preview: accounts, commissions and messages stay in this browser and do not reach real makers or clients.';
  else if (api.serverAi && !session.user) note = 'Sign in to design with Claude. While you are signed out, a simple offline sketch reader answers, and it cannot see photos.';
  $('notice').hidden = !note;
  $('notice').textContent = note;
}

function go(hash) { if (location.hash === `#${hash}`) route(); else location.hash = hash; }

async function route() {
  const mine = ++visit;
  leaving.splice(0).forEach((stop) => stop());
  const name = location.hash.slice(1);
  if (name === 'signatures') return;
  const view = name === 'studio' || Object.hasOwn(PAGES, name) ? name : 'home';
  $('view-home').hidden = view !== 'home';
  $('view-studio').hidden = view !== 'studio';
  if (view !== 'studio') leaveStudio(); // frees the 3D view
  const root = $('view-page');
  root.hidden = view === 'home' || view === 'studio';
  root.className = `page page--${view}`;
  root.replaceChildren();
  drawNav(view);
  scrollTo(0, 0);
  if (view === 'studio') drawStudio();
  if (view === 'home') drawTrait();
  if (!root.hidden) root.replaceChildren(loading());

  await refreshUser();
  if (mine !== visit) return;
  drawNav(view);
  drawNotice();
  syncOnce();
  if (view === 'studio') return drawStudio(); // the save button depends on who is signed in
  if (view === 'home') return;

  const ctx = { root, go, signOut, alive: () => mine === visit, onLeave: (stop) => leaving.push(stop) };
  const page = PAGES[view];
  if (page.role && session.user?.role !== page.role) {
    const maker = page.role === 'maker';
    root.replaceChildren(el('div', { class: 'state state--gate' },
      el('h2', {}, maker ? 'For watchmakers' : 'Your account'),
      el('p', {}, session.user ? `This page is for ${maker ? 'watchmaker' : 'client'} accounts. Sign out to switch.` : `Sign in as a ${maker ? 'watchmaker' : 'client'} to continue.`),
      session.user ? el('button', { type: 'button', class: 'btn small', onclick: signOut }, 'Sign out')
        : el('button', { type: 'button', class: 'btn primary', onclick: () => signIn(view, page.role) }, 'Sign in')));
    return;
  }
  page.draw(ctx);
}

// The trait: one hairline that underlines the sentence on the home page, travels, and rings the watch.
// It is drawn from where those two actually sit, so it holds at every width; narrow screens keep the underline and the ring alone.
function drawTrait() {
  const hero = $('hero'), path = $('trait-path');
  if ($('view-home').hidden) return;
  const h = hero.getBoundingClientRect(), a = $('hero-brief').getBoundingClientRect(), m = $('medal').getBoundingClientRect();
  const x0 = a.left - h.left, x1 = a.right - h.left, y = a.bottom - h.top;
  const R = m.width / 2 + 22, cx = m.left - h.left + m.width / 2, cy = m.top - h.top + m.height / 2, left = cx - R;
  const traced = matchMedia('(min-width: 988px)').matches && left - x1 > 24 && m.width > 0;
  hero.classList.toggle('hero--traced', traced);
  const n = (v) => v.toFixed(1);
  path.setAttribute('d', traced ? `M${n(x0)} ${n(y)}H${n(x1)}C${n(x1 + (left - x1) * 0.8)} ${n(y)} ${n(left)} ${n(y - (y - cy) * 0.35)} ${n(left)} ${n(cy)}A${n(R)} ${n(R)} 0 0 1 ${n(cx + R)} ${n(cy)}A${n(R)} ${n(R)} 0 0 1 ${n(left)} ${n(cy)}` : '');
}
if (typeof ResizeObserver === 'function') new ResizeObserver(drawTrait).observe($('hero'));
addEventListener('resize', drawTrait);
document.fonts?.ready.then(drawTrait);

initStudio();
addEventListener('hashchange', route);
route();
ready.then(drawNotice);
