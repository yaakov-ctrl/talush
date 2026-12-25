/**
 * Real e-mail through Resend (https://resend.com): one HTTPS call per message, no package needed.
 * On only when the server is given RESEND_API_KEY and MAIL_FROM (an address on a domain verified at Resend).
 * A mail that cannot be sent never breaks what the person was doing: it is logged and the answer is false.
 */
export function createMailer({ apiKey = '', from = '', fetcher = globalThis.fetch, log = console.error } = {}) {
  const key = String(apiKey ?? '').trim(), sender = String(from ?? '').trim();
  const live = Boolean(key && sender);
  let issue = null; // why the last mail failed, in a word: for the health check, never an address
  /** @param {{to:string, subject:string, text:string}} mail */
  async function send({ to, subject, text }) {
    if (!live) return false;
    try {
      const res = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: sender, to: [to], subject, text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) { issue = null; return true; }
      issue = res.status === 401 ? 'key-refused' : res.status === 403 ? 'sender-not-verified' : res.status === 429 ? 'rate-limited' : `status-${res.status}`;
      log('Mail was not sent:', res.status);
    } catch (err) {
      issue = 'no-answer';
      log('Mail was not sent:', err?.name ?? 'error');
    }
    return false;
  }
  return { live, send, issue: () => issue };
}

/** The mailer the environment asks for; off without both values. */
export const mailerFromEnv = (env = process.env) => createMailer({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM });
