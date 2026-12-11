import type { FastifyInstance } from 'fastify';
import type { createFakeGoogleOAuth } from '../../auth/fake-google-oauth';

export const FAKE_CONSENT_PATH = '/dev/fake-google/consent';
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Development only: a consent page standing in for Google, so sign-in works with no Google project. */
export function registerFakeGoogleConsent(app: FastifyInstance, fake: ReturnType<typeof createFakeGoogleOAuth>, defaultSub: string) {
  app.get(FAKE_CONSENT_PATH, async (req, reply) => {
    const url = new URL(req.url, 'http://fake');
    const sub = url.searchParams.get('sub');
    if (!sub) {
      const hidden = [...url.searchParams].map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`).join('');
      return reply
        .type('text/html')
        .send(`<!doctype html><title>Fake Google</title><form>${hidden}<label>Account sub <input name="sub" value="${escape(defaultSub)}"></label> <label>Display name <input name="name" value="Fictional Owner"></label> <button>Continue</button></form>`);
    }
    const name = url.searchParams.get('name') || undefined;
    url.searchParams.delete('sub');
    url.searchParams.delete('name');
    const query = fake.consent(`http://fake${url.pathname}?${url.searchParams}`, { sub, name });
    return reply.redirect(`${url.searchParams.get('redirect_uri')}?${query}`);
  });
}
