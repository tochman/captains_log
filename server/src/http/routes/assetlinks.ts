import type { FastifyInstance } from 'fastify';

export const ANDROID_PACKAGE = 'org.captainslog.app';

/**
 * Digital Asset Links statement (D2). Android verifies the release app's
 * https://<domain>/app/oauth-return App Link against it. Without it, the sign-in return opens in
 * the browser instead of the app. Public by design: it holds only the package name and the
 * signing certificate's fingerprint.
 */
export function registerAssetLinksRoutes(app: FastifyInstance, fingerprints: string[]) {
  if (fingerprints.length === 0) return;
  const statement = [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
    },
  ];
  app.get('/.well-known/assetlinks.json', async (_req, reply) => reply.type('application/json').send(statement));
}
