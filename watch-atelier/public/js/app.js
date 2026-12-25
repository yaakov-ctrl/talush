// Routing and role-aware navigation. Each flow lives in ./ui/.
import { $, el, storage, loading } from './ui/dom.js';
import { session, ready, refreshUser, selection, signIn, afterSignIn, backend, designs } from './ui/session.js';
import { initStudio, drawStudio, drawInspiration, leaveStudio, forgetPhotos, forgetIntent, resetJourney, syncDesigns, journey, save } from './ui/studio.js';
import { drawDossier } from './ui/dossier.js';
import { drawAuth } from './ui/auth.js';
import { drawDesigns, drawWatch } from './ui/designs.js';
import { drawCommissions, drawOrder } from './ui/orders.js';
import { drawMakerWelcome, drawDashboard, drawOpen, drawOrders, drawMoney, drawJob, drawWorkshop } from './ui/maker.js';
import { drawOwner, drawCase } from './ui/owner.js';
import { drawPiece, drawMyGallery } from './ui/makergallery.js'; // maker gallery: watchmakers' own designs
import { drawPageBuilder, drawMakerPage, drawDirectory } from './ui/makerpage.js';
import { leavingVersions } from './ui/catalogue.js';

// `role` marks views that need a signed-in user of that kind.
const PAGES = {
  dossier: { draw: drawDossier },
  inspiration: { draw: drawInspiration },
  signin: { draw: (ctx) => drawAuth(ctx, 'signin') },
  join: { draw: (ctx) => drawAuth(ctx, 'join') },
  reset: { draw: (ctx) => drawAuth(ctx, 'reset') },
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
  mypage: { role: 'maker', draw: drawPageBuilder },
  watchmakers: { role: 'client', draw: drawDirectory },
  maker: { draw: drawMakerPage },
  piece: { draw: drawPiece }, // maker gallery: one watchmaker's design, open to everybody
  mygallery: { role: 'maker', draw: drawMyGallery }, // maker gallery: the watchmaker's own list
  owner: { role: 'owner', draw: drawOwner },
  case: { role: 'owner', draw: drawCase },
};
const ALIAS = { gallery: 'inspiration', login: 'signin', signup: 'join', register: 'join', 'my-designs': 'designs', mydesigns: 'designs', finalise: 'dossier', finalize: 'dossier', orders: 'orders', account: 'signin', forgot: 'reset' };
const PARENT = { piece: 'inspiration', mygallery: 'makers', watch: 'designs', order: 'commissions', job: 'orders', join: 'signin', reset: 'signin', case: 'owner', mypage: 'makers' };

let visit = 0, leaving = [], synced = null;

/** A client's designs made before signing in join their catalogue as soon as they are signed in, without pressing save. */
function syncOnce() {
  const user = session.user;
  if (!designs(user) || synced === user.id) return;
  synced = user.id;
  syncDesigns().catch((e) => { synced = null; console.error('Not saved yet:', e.message); });
}

function drawNav(view) {
  const user = session.user;
  const links = user?.role === 'maker'
    ? [['makers', 'Workshop'], ['requests', 'Requests'], ['orders', 'Orders'], ['money', 'Money']]
    : user?.role === 'owner' ? [['owner', 'Owner'], ['studio', 'Studio'], ['inspiration', 'Gallery'], ['designs', 'My designs']]
    : user ? [['studio', 'Studio'], ['inspiration', 'Gallery'], ['designs', 'My designs'], ['commissions', 'Commissions'], ['watchmakers', 'Watchmakers']]
      : [['studio', 'Studio'], ['inspiration', 'Gallery'], ['signin', 'Sign in']];
  $('nav').replaceChildren(...links.map(([hash, label]) => el('a', { href: `#${hash}`, class: hash === 'signin' ? 'nav-cta' : false, ...(hash === 'signin' && { onclick: () => afterSignIn.clear() }), 'aria-current': (PARENT[view] ?? view) === hash ? 'page' : false }, label)),
    ...(user ? [el('a', { class: 'nav-user', href: user.role === 'maker' ? '#workshop' : '#signin', title: 'Your account and details', 'aria-current': view === 'signin' || view === 'workshop' ? 'page' : false }, user.name), el('button', { type: 'button', class: 'quiet nav-signout', onclick: signOut }, 'Sign out')] : []));
  if (user && user.role !== 'owner') bell(user);
  // Signed in, a narrow screen folds the links into one "Menu" button, so the header stays one row and Sign out stays in reach.
  const top = document.querySelector('.top');
  top.classList.toggle('top--menu', Boolean(user));
  $('nav-toggle').hidden = !user;
  openMenu(false);
  $('foot-account').textContent = user ? 'Your account' : 'Sign in';
}
/** A count on the menu: unread messages and orders waiting for this person. Asked again on every change of page. */
let bellAsk = 0;
async function bell(user) {
  const mine = ++bellAsk;
  try {
    const list = await (await backend()).commissions.list();
    if (mine !== bellAsk || session.user?.id !== user.id) return;
    const unread = (r) => (r.unread ?? 0) + [...(r.quotes ?? []), ...(r.questions ?? [])].reduce((sum, q) => sum + (q.unread ?? 0), 0);
    const n = list.reduce((sum, r) => sum + unread(r) + (r.order && !r.order.cancelled && r.order.next.actor === user.role ? 1 : 0), 0);
    const link = $('nav').querySelector(`a[href="#${user.role === 'maker' ? 'orders' : 'commissions'}"]`);
    link?.querySelector('.nav-count')?.remove();
    if (link && n > 0) link.append(el('span', { class: 'nav-count', title: 'Unread messages and steps waiting for you' }, String(n)));
  } catch { /* the menu works without the count */ }
}
function openMenu(open) {
  document.querySelector('.top').classList.toggle('top--open', open);
  $('nav-toggle').setAttribute('aria-expanded', String(open));
  $('nav-toggle').textContent = open ? 'Close' : 'Menu';
}
$('nav-toggle').addEventListener('click', () => openMenu($('nav-toggle').getAttribute('aria-expanded') !== 'true'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('nav-toggle').getAttribute('aria-expanded') === 'true') { openMenu(false); $('nav-toggle').focus(); } });
document.addEventListener('click', (e) => { if ($('nav-toggle').getAttribute('aria-expanded') === 'true' && e.target instanceof Element && !e.target.closest('.top')) openMenu(false); });

async function signOut() {
  const leaving = session.user?.id;
  try { await session.api.logout(); } catch (e) { console.error(e); }
  session.user = null;
  synced = null;
  selection.clear();
  afterSignIn.clear();
  forgetIntent();
  forgetPhotos();
  clearChat(leaving);
  storage.set('atelier.journey', { ...storage.get('atelier.journey', {}), notes: '' });
  go('home');
}

/**
 * The conversation and the watches are private: they go with the account, so the next person at this browser starts from a blank page.
 * Everything of theirs is already in their catalogue. A drawing that belongs to nobody (made signed out, never kept) stays.
 */
function clearChat(leaving) {
  resetJourney(); // also stops a reply still being drawn
  journey.versions = leavingVersions(journey.versions, leaving);
  journey.at = -1;
  save();
  $('brief').value = '';
  drawStudio();
}

function drawNotice() {
  const api = session.api;
  // One line said once after an action (signed in with the other kind of account, say); it goes with the next page.
  const flash = storage.get('atelier.flash', '');
  if (flash) storage.set('atelier.flash', '');
  let note = typeof flash === 'string' ? flash : '';
  if (note) { /* said */ } else if (!api) note = 'Sign-in could not be reached. You can still design; reload the page to try again.';
  else if (api.mode === 'demo') note = 'Demo: everything stays in this browser.';
  else if (api.serverAi && !session.user) note = 'Sign in for the full designer. Signed out, a simple offline reader answers.';
  $('notice').hidden = !note;
  $('notice').textContent = note;
}

function go(hash) { if (location.hash === `#${hash}`) route(); else location.hash = hash; }

async function route() {
  const mine = ++visit;
  leaving.splice(0).forEach((stop) => stop());
  const asked = location.hash.slice(1);
  if (asked === 'signatures') return;
  const name = ALIAS[asked] ?? asked; // other words people type or link to for the same page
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
  const ownerToo = (view === 'designs' || view === 'watch') && session.user?.role === 'owner'; // Trait's own account keeps a catalogue too
  if (page.role && session.user?.role !== page.role && !ownerToo) {
    const maker = page.role === 'maker', kind = page.role === 'owner' ? 'Trait’s own' : maker ? 'watchmaker' : 'client';
    root.replaceChildren(el('div', { class: 'state state--gate' },
      el('h1', { class: 'page-title' }, maker ? 'For watchmakers' : 'Your account'),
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
$('attach-inline').addEventListener('click', () => $('photo-input').click()); // phones: the photo button inside the message field
addEventListener('hashchange', route);
route();
ready.then(drawNotice);
