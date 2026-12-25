// Routing and role-aware navigation. Each flow lives in ./ui/.
import { $, el, storage, loading } from './ui/dom.js';
import { session, ready, refreshUser, selection, signIn, afterSignIn } from './ui/session.js';
import { initStudio, drawStudio, drawInspiration, leaveStudio, forgetPhotos, resetJourney, syncDesigns, journey, save } from './ui/studio.js';
import { drawDossier } from './ui/dossier.js';
import { drawAuth } from './ui/auth.js';
import { drawDesigns, drawWatch } from './ui/designs.js';
import { drawCommissions, drawOrder } from './ui/orders.js';
import { drawMakerWelcome, drawDashboard, drawOpen, drawOrders, drawMoney, drawJob, drawWorkshop } from './ui/maker.js';
import { drawOwner, drawCase } from './ui/owner.js';

// `role` marks views that need a signed-in user of that kind.
const PAGES = {
  dossier: { draw: drawDossier },
  inspiration: { draw: drawInspiration },
  signin: { draw: (ctx) => drawAuth(ctx, 'signin') },
  join: { draw: (ctx) => drawAuth(ctx, 'join') },
  designs: { role: 'client', draw: drawDesigns },
  watch: { role: 'client', draw: drawWatch },
  commissions: { role: 'client', draw: drawCommissions },
  order: { role: 'client', draw: drawOrder },
  makers: { draw: (ctx) => (session.user?.role === 'maker' ? drawDashboard(ctx) : drawMakerWelcome(ctx)) },
  requests: { role: 'maker', draw: drawOpen },
  job: { role: 'maker', draw: drawJob },
  orders: { role: 'maker', draw: drawOrders },
  money: { role: 'maker', draw: drawMoney },
  workshop: { role: 'maker', draw: drawWorkshop },
  owner: { role: 'owner', draw: drawOwner },
  case: { role: 'owner', draw: drawCase },
};
const PARENT = { watch: 'designs', order: 'commissions', job: 'orders', join: 'signin', case: 'owner' };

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
    ? [['makers', 'Workshop'], ['requests', 'Requests'], ['orders', 'Orders'], ['money', 'Money']]
    : user?.role === 'owner' ? [['owner', 'Owner']]
    : user ? [['studio', 'Studio'], ['designs', 'My designs'], ['commissions', 'Commissions']]
      : [['studio', 'Studio'], ['inspiration', 'Gallery'], ['signin', 'Sign in']];
  $('nav').replaceChildren(...links.map(([hash, label]) => el('a', { href: `#${hash}`, class: hash === 'signin' ? 'nav-cta' : false, 'aria-current': (PARENT[view] ?? view) === hash ? 'page' : false }, label)),
    ...(user ? [el('a', { class: 'nav-user', href: user.role === 'maker' ? '#workshop' : '#signin', title: 'Your account and details', 'aria-current': view === 'signin' || view === 'workshop' ? 'page' : false }, user.name), el('button', { type: 'button', class: 'quiet nav-signout', onclick: signOut }, 'Sign out')] : []));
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
  else if (api.mode === 'demo') note = 'Demo: everything stays in this browser.';
  else if (api.serverAi && !session.user) note = 'Sign in for the full designer. Signed out, a simple offline reader answers.';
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
    const maker = page.role === 'maker', kind = page.role === 'owner' ? 'Trait’s own' : maker ? 'watchmaker' : 'client';
    root.replaceChildren(el('div', { class: 'state state--gate' },
      el('h2', {}, maker ? 'For watchmakers' : 'Your account'),
      el('p', {}, session.user ? `This page is for ${kind} accounts. Sign out to switch.` : page.role === 'owner' ? 'Sign in with Trait’s own account to continue.' : `Sign in as a ${kind} to continue.`),
      session.user ? el('button', { type: 'button', class: 'btn small', onclick: signOut }, 'Sign out')
        : el('button', { type: 'button', class: 'btn primary', onclick: () => signIn(view, page.role) }, 'Sign in')));
    return;
  }
  page.draw(ctx);
}

// Light or dark: the device decides until the client does; the choice is remembered.
$('theme-toggle').addEventListener('click', () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  storage.set('atelier.theme', root.dataset.theme);
  if (!$('view-studio').hidden) drawStudio(); // drawings that borrow the page's colours follow
});

initStudio();
addEventListener('hashchange', route);
route();
ready.then(drawNotice);
