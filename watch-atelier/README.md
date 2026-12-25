# Trait

Describe a watch in a sentence or start from a photo in the gallery, change it by talking or by tapping its parts, keep every version in your own catalogue, and invite watchmakers to quote.

Two ways to run it. `npm start` is the real site: accounts, a catalogue per user, orders. Serving `public/` as plain files (`python3 -m http.server` inside it, or a shared preview) is the demo: everything is kept in that browser, there are no passwords, and no server is needed.

```
npm install
npm test
npm start        # http://127.0.0.1:3000
```

The designer uses Claude: set `ANTHROPIC_API_KEY` for the server, or open the shared preview, which asks Claude on the viewer's account. Without either, a simple offline reader picks up materials, shapes, colours and styles.

## Limits of this prototype
- The live Claude paths have only been tested with stand-ins.
- Dimensions come from catalogue and secondary sources and need checking against current drawings.
- Drawings are to scale but schematic, not photographs.
- Google sign-in has only been tested with a stand-in key, never with Google itself.
- No real payments yet: orders run on the demo payment provider, labelled "Demo payment: no money moves" on every screen, in the conversation and on every receipt and payout statement (see Orders and payments). No e-mail is sent (each one is written to `mail.log` instead, the password link included) and there is no email verification. Data is stored in a JSON file (or in the browser for the preview); run one server process per data folder.

## Sign in with Google
Off until you give the server an OAuth client ID. It never appears in the browser demo. Google renames these screens from time to time.

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create or choose a project.
2. Open **Google Auth Platform** (formerly "OAuth consent screen"). Under **Branding**, give the app name and support email. Under **Audience**, choose **External**. While it is in *Testing*, only the test users you list can sign in; **Publish app** opens it to everyone. Only the basic `openid`, `email` and `profile` details are used.
3. Under **Clients**, choose **Create client**, type **Web application**.
4. Add **Authorized JavaScript origins**: your site, such as `https://atelier.example.com` (no path). For local work add both `http://localhost` and `http://localhost:3000`, and open the site as `localhost`, not `127.0.0.1`. No redirect URI and no client secret are needed.
5. Start the server with the client ID (it is public, not a secret):

```
GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com npm start
```

The server must be able to reach `www.googleapis.com` to fetch Google's signing keys. Behind a TLS proxy, send `X-Forwarded-Proto: https` so cookies are marked `Secure`.

How accounts work: the role is chosen at first sign-in, and Google-made watchmaker accounts need verification like any other. Accounts are recognised by Google's account id. If a password account already has the same email, Google is connected only after that password is entered, because those addresses were never verified. If someone else registered your client's address, they cannot sign in with Google until you remove or correct that account by hand (stop the server, then edit `db.json`).

## Photo (the Photo tab)
Photoreal pictures are off until the server has a Google Gemini API key. A signed-in user can then ask for a photo of the design on screen (three-quarter, front, on the wrist or back) in the studio's Photo tab; the technical drawing stays the build reference. Without a key, and in the static preview, the tab shows a studio still of the 3D model, and the Download menu (drawing as PNG and SVG, 3D picture, share) works everywhere.

```
GEMINI_API_KEY=... npm start
```

- The model is `gemini-3-pro-image`; set `IMAGE_MODEL` to use another Gemini image model. Calls go to `generativelanguage.googleapis.com` and are billed by Google.
- The prompt is built from catalogue values, plus the lettering the client asked to have on the side of the watch being photographed (engraving and marks), quoted and cleaned. The browser sends two pictures it made from the design as references: the drawing (PNG) and a still of the 3D model. Nothing about the person is sent.
- When Google answers 429 (quota or the project's spending cap) the client is told photos are paused and nothing is taken from their daily photos; raise the cap in Google AI Studio / Cloud billing.
- Pictures are stored in `DATA_DIR/renders`, readable only by the user who made them, and reused for the same design.
- Behind an HTTPS proxy also set `NODE_USE_ENV_PROXY=1` (needs a Node version that supports it).
- Images from Gemini carry Google's invisible SynthID watermark.

| Variable | Default | Meaning |
|---|---|---|
| `IMAGE_DAILY_PER_USER` / `MAX_PHOTOS_PER_DAY` (or `IMAGE_DAILY_GLOBAL`) | 8 / 40 | new photos per UTC day, per person and for the whole site: the cost guard (each photo is about $0.13 at Google) |
| `IMAGE_SIZE` | 2K | photo size asked of Google: 1K, 2K or 4K (3:4) |
| `IMAGE_CONCURRENCY` | 2 | pictures being made at once |
| `IMAGE_TIMEOUT_MS` | 180000 | when a request is abandoned |
| `RENDERS_PER_USER` / `RENDER_GLOBAL_BYTES` | 20 / 1 GB | stored pictures; the oldest are deleted first |

## Watchmaker verification
A new watchmaker sees no commissions or client photos until approved. Check who they are, then:

```
node server/verify-maker.js maker@example.com            # approve
node server/verify-maker.js maker@example.com --revoke   # withdraw
```

It is safe while the server runs (it writes `verified.json`, never `db.json`). Set `DATA_DIR` if the server uses it. For local testing only, `OPEN_MAKERS=1` lets every watchmaker in. The browser demo verifies automatically.

Clients are told, beside every offer: "Verified: Trait approved this watchmaker by hand before they could see designs or send offers." The script only records your approval, so the claim is as true as your check: confirm the person's identity, that the workshop exists and is in the country on their profile, and that they have made watches before, and keep a note of what you saw. With `OPEN_MAKERS=1` and in the browser demo nobody is shown as verified; offers are labelled "Demo watchmaker".

Every watchmaker gives a country (list in `public/js/countries.js`). A client can ask for offers from chosen countries only (`offersFrom` on the commission); watchmakers elsewhere do not see it and cannot quote.

## Orders and payments

After a client accepts an offer, client and watchmaker share one order page: the same steps, photos, money and conversation, read from one record. The rules live in `public/js/market.js` (used by the server and by the browser demo); the server routes are in `server/orders.js`.

Money rules as built: the client pays Trait, never the watchmaker. The deposit is paid on acceptance and released when the client approves the drawing. The second payment is paid, and released, after the client approves the movement and case. The final payment is paid after the client approves the final photos and released when the client confirms delivery, or 21 days after shipping (the only automatic release). A dispute freezes whatever is held until the owner decides. Trait's fee is taken from each release.

| Setting | Meaning |
| --- | --- |
| `PAYMENT_PROVIDER` | `demo` (default: nothing moves) or `stripe`. Stripe is used only when both keys below are set. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe keys. The webhook address is `/api/payments/webhook`. |
| `PLATFORM_FEE_PERCENT` | Trait's fee, 0 to 50. The default of 10 is a placeholder: the owner decides. |
| `PAYOUT_HOLD_DAYS` | Days a released payment waits before it is sent to the watchmaker's bank, 0 to 30. Default 3. A dispute opened in that time takes the payment back into Trait's hands. |
| `OWNER_EMAIL`, `OWNER_PASSWORD` | Trait's own account (password of 12 characters or more). It opens the Owner page: watchmakers waiting for approval, disputes, late steps. Nobody can register with that address. |
| `PUBLIC_URL` | The site's public address, for payment return links. |

The Stripe code in `server/payments.js` (Connect, separate charges and transfers) was written from documentation and has never run against Stripe. Test it with Stripe test keys before any real use.

E-mail is a stub: each mail that would be sent is written to `mail.log` in the data folder (never message text). Every order event is appended to `audit.log` there.

## Server settings
The Claude designer needs a signed-in user. All settings are optional environment variables.

| Variable | Default | Meaning |
|---|---|---|
| `PORT`, `HOST`, `DATA_DIR` | 3000, 127.0.0.1, `./data` | where to listen and store |
| `DESIGN_DAILY_PER_USER` / `DESIGN_DAILY_GLOBAL` | 40 / 500 | Claude requests per UTC day |
| `DESIGN_CONCURRENCY` | 4 | Claude requests at once |
| `UPLOAD_USER_BYTES` / `UPLOAD_GLOBAL_BYTES` | 20 MB / 1 GB | stored photos, in bytes |
| `SESSIONS_PER_USER` | 5 | the oldest sign-in ends first |
| `REGISTRATIONS_PER_DAY` / `REGISTRATIONS_PER_IP` | 200 / 20 | new accounts per UTC day |
| `LOGIN_PER_EMAIL` | 10 | failed sign-ins per address in 15 minutes |
| `TRUST_PROXY` | off | number of reverse proxies in front; the client address is then read from `X-Forwarded-For` |
| `ALLOWED_HOSTS` | any | comma-separated `Host` names to accept |
| `GOOGLE_CLIENT_ID` | off | enables Sign in with Google |

Photos that no commission shows are deleted after an hour, and only the newest five per user are kept until then. Behind a proxy, set `TRUST_PROXY`, or all visitors share one rate limit.

## Pages
Addresses are `#` routes and each can be opened directly: `#home`, `#studio`, `#inspiration` (also `#gallery`), `#designs` (My designs: one card per watch), `#watch` (one watch and its versions), `#dossier` (finalise: specification, watchmaker's sheet, invite watchmakers), `#signin`, `#join`, `#reset`, `#commissions`, `#order`, `#watchmakers`, and for watchmakers `#makers`. The light or dark theme follows the device until the switch in the header is used, and is then remembered.

On screens up to 987 px wide the studio is one column: the watch, one sliding row of parts, the ideas, a folded "Details" section, and the chat as a composer fixed to the bottom that opens as a sheet. Save, Download and Undo sit behind one "more" button beside Finalise.

## Passwords
- Forgot password: "Forgot password?" on the sign-in page asks for the address (`POST /api/password/forgot`). The answer is the same whether or not an account exists. For an account, a link that works once, for one hour, is written to `mail.log` in the data folder (the mail stub: connect a mail provider there before going live). Opening the link asks for a new password (`POST /api/password/reset`), signs in, and ends every other sign-in. Three requests per address in 15 minutes.
- Change password: on the account page (`POST /api/password`), with the current password. Other devices are signed out. An account made with Google alone can set a password there.

## Downloads
Every file (pictures, drawings, ZIP packages, the watchmaker's sheet as one self-contained HTML file, receipts and payout statements) is saved through `saveBlob` in `public/js/photokit.js`, and the button says "Saved" only after the save has really finished. Inside a sandboxed preview frame, where download links, printing, the share sheet and the clipboard are blocked, the same function hands the file to the preview's own save dialog; "Print or save as PDF" is hidden there and "Share" saves the picture instead.

See [PLAN.md](PLAN.md) and [docs/RESEARCH.md](docs/RESEARCH.md).
