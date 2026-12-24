// Routing and role-aware navigation. Each flow lives in ./ui/.
import { $, el, storage, loading } from './ui/dom.js';
import { session, ready, refreshUser, selection, signIn, afterSignIn } from './ui/session.js';
import { initStudio, drawStudio, forgetPhotos, resetJourney, journey, save } from './ui/studio.js';
import { drawDossier } from './ui/dossier.js';
import { drawAuth } from './ui/auth.js';
import { drawDesigns } from './ui/designs.js';
import { drawCommissions, drawOrder } from './ui/orders.js';
import { drawMakerWelcome, drawOpen, drawOrders, drawJob, drawWorkshop } from './ui/maker.js';

// `role` marks views that need a signed-in user of that kind.
const PAGES = {
  dossier: { draw: drawDossier },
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

let visit = 0, leaving = [];

function drawNav(view) {
  const user = session.user;
  const links = user?.role === 'maker'
    ? [['makers', 'Commissions'], ['orders', 'My orders'], ['workshop', 'Workshop']]
    : user ? [['studio', 'Studio'], ['designs', 'My designs'], ['commissions', 'Commissions']]
      : [['studio', 'Studio'], ['commissions', 'Commissions'], ['makers', 'For makers'], ['signin', 'Sign in']];
  $('nav').replaceChildren(...links.map(([hash, label]) => el('a', { href: `#${hash}`, 'aria-current': (PARENT[view] ?? view) === hash ? 'page' : false }, label)),
    ...(user ? [el('span', { class: 'nav-user' }, user.name), el('button', { type: 'button', class: 'quiet nav-signout', onclick: signOut }, 'Sign out')] : []));
}

async function signOut() {
  try { await session.api.logout(); } catch (e) { console.error(e); }
  session.user = null;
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
  else if (api.serverAi && !session.user) note = 'Sign in to design with Claude. While you are signed out, proposals come from a simple offline sketch reader that cannot see photos.';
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
        : el('button', { type: 'button', class: 'btn gold', onclick: () => signIn(view, page.role) }, 'Sign in')));
    return;
  }
  page.draw(ctx);
}

initStudio();
addEventListener('hashchange', route);
route();
ready.then(drawNotice);
