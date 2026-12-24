# Build contract (shared by all agents)

Product: a client describes a watch (words and reference photos), gets buildable directions, refines, finalises, commissions; watchmakers sign in, quote, chat and move the order through production. English, luxurious, mobile-friendly. No build step, vanilla ES modules, Node >= 20, only dependency @anthropic-ai/sdk. "AI proposes, engine.js decides" stays absolute. All user-supplied text reaches the DOM through textContent, never markup.

## File ownership (do not edit files you do not own; report needed changes instead)
- backend: server.js, server/* except ai.js, public/js/market.js, public/js/api.js (new), test/server.test.js
- chat/AI: public/js/designer.js, server/ai.js, public/js/catalog.js, public/js/engine.js, test/engine.test.js, test/designer.test.js (new)
- frontend: public/index.html, public/js/app.js, public/js/ui/*.js (new)
- rendering: public/js/render.js
- research: docs/RESEARCH.md
- later design pass: public/styles.css and markup classes

## Client data layer (public/js/api.js)
`export async function createBackend()` returns one interface for server mode and browser demo mode (no server, e.g. the shared preview). All methods async, throw Error(message).
- mode: 'server' | 'demo'; ai: boolean (server has Claude)
- me() -> user|null; register({role:'client'|'maker', name, email, password, workshop, country, bio}); login({email,password}); logout()
  Demo mode NEVER asks for or stores passwords or emails: register/login take {role,name,workshop} and it is labelled a demo.
- designs.list() -> [{id,name,design,updatedAt}]; designs.save({id?,name,design}); designs.remove(id)
- commissions.create({title,notes,design,reference}) (client); commissions.list() (client: own with quotes; maker: open ones plus ones they quoted/won, each with myQuote); commissions.get(id)
- commissions.quote(id,{price,currency,weeks,quality,notes,confirmed}) (maker, one live quote per maker, resubmit replaces); commissions.accept(id,quoteId) (client)
- commissions.advance(id,stage): awarded -> drawing_sent (maker) -> drawing_approved (client) -> in_production -> testing -> delivered (maker)
- commissions.messages(id,makerId?) -> [{id,from:'client'|'maker',text,createdAt}]; commissions.send(id,text,makerId?): one private thread per commission and maker; client passes makerId, maker omits it. A client can message any maker who quoted.
- upload(dataUrl) -> {id,url}: jpeg/png/webp, max 2 MB
- user = {id,role,name,email?,workshop,country,bio,verified}
- request = {id,title,notes,design,reference (url|null),status,createdAt,client:{name},quotes (client only),myQuote (maker only),acceptedQuoteId}
- quote = {id,makerId,maker,price,currency,weeks,quality,notes,createdAt}

Server: scrypt password hashing, random session tokens in HttpOnly SameSite=Strict cookies, rate limits on auth and design, role and ownership checks on every route, same-origin check on POSTs, magic-byte check on uploads, private uploads (owner, or a maker who can see the commission).

## Designer contract
- POST api/design {prompt,current,history,locks,images?: data URL[] (max 2)} -> {message, options:[{name,story,design,adjusted}], suggestions}
- server.js calls designer(prompt, current, history, locks, images)
- designer.js exports buildPrompt({brief,current,history,locks,imageCount}), readReply, applyLocks, sketch, alternatives, productionRoute, PARTS, LOCKS, SUGGESTIONS
- `options: []` with a message is valid (a pure answer to a question, e.g. "what is a tourbillon?" or "why is it so thick?"); a reply with no options array is still rejected.
- A reference photo is inspiration only: never copy another house's logo, name or signature trade dress.
- In the shared preview the browser calls `await sample.json(prompt, {cache:false, signal, images: Blob[]})`, images only if `(await sample.limits()).images`; `sample = await window.claude?.use('sample')`, null when unavailable.

## Run
npm test; PORT=<yours> node server.js (use a unique port and a temp data dir if configurable; delete data/ afterwards). Playwright is preinstalled: require('playwright'). Do not commit or push; do not publish artifacts.
