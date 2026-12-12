import type { Db } from '../db';
import type { Vault } from '../crypto/vault';
import type { Clock } from '../clock';
import { ProviderError } from '../errors';
import type { GoogleOAuth } from './oauth';

/**
 * research.md §R1, option A: the minimum set; anything more or less is refused (FR-005). `openid`
 * stays so the grant's account `sub` can be matched to the owner; the email is not needed (ADR 0001 D4).
 */
export const REQUIRED_SCOPES = ['openid', 'https://www.googleapis.com/auth/drive.file'] as const;
// Google reports an expired and a revoked grant the same way (invalid_grant), so both end as REVOKED.
// EXPIRED stays in the contract for a distinction Google does not let us make.
export type GoogleStatus = 'NOT_CONNECTED' | 'CONNECTED' | 'EXPIRED' | 'REVOKED';

const PROBE_EVERY_MS = 5 * 60_000;

const AAD = 'google-refresh-token';

export const hasExactScopes = (granted: string[]) =>
  granted.length === REQUIRED_SCOPES.length && REQUIRED_SCOPES.every((s) => granted.includes(s));

/** data-model.md GoogleConnection (singleton row). The token never leaves this module in clear text. */
export function createGoogleConnection(db: Db, vault: Vault, oauth: GoogleOAuth, now: Clock) {
  const row = () =>
    db.prepare('SELECT status, refresh_token_enc AS enc, root_folder_id AS root FROM google_connection WHERE id = 1').get() as {
      status: GoogleStatus;
      enc: Buffer | null;
      root: string | null;
    };
  const setStatus = (s: GoogleStatus) => db.prepare('UPDATE google_connection SET status = ? WHERE id = 1').run(s);
  const clear = () =>
    db
      .prepare("UPDATE google_connection SET status = 'NOT_CONNECTED', refresh_token_enc = NULL, granted_scopes = NULL, connected_at = NULL WHERE id = 1")
      .run();
  const refreshToken = () => {
    const { enc } = row();
    if (!enc) throw new ProviderError('AUTH_REVOKED');
    return new TextDecoder().decode(vault.open(enc, AAD));
  };

  let probedAt = 0;

  return {
    status: () => row().status,
    store(o: { refreshToken: string; scopes: string[] }) {
      if (!hasExactScopes(o.scopes)) throw new Error('scopes differ from the required set');
      db.prepare("UPDATE google_connection SET status = 'CONNECTED', refresh_token_enc = ?, granted_scopes = ?, connected_at = ? WHERE id = 1").run(
        vault.seal(new TextEncoder().encode(o.refreshToken), AAD),
        JSON.stringify(o.scopes),
        now().toISOString(),
      );
    },
    /** For the real Docs adapter (US4). Revoked or expired → status updated, AUTH_REVOKED thrown. */
    async accessToken() {
      if (row().status !== 'CONNECTED') throw new ProviderError('AUTH_REVOKED');
      try {
        return await oauth.refreshAccessToken(refreshToken());
      } catch (e) {
        if (e instanceof ProviderError && e.kind === 'AUTH_REVOKED') setStatus('REVOKED');
        throw e;
      }
    },
    /**
     * Ask Google whether the grant still stands (at most once every five minutes), so a grant the
     * owner withdrew shows as REVOKED when the app opens, not only after an entry fails to save.
     * Only a refusal counts: if Google cannot be reached the status is left as it was.
     */
    async verify() {
      if (row().status !== 'CONNECTED' || now().getTime() - probedAt < PROBE_EVERY_MS) return;
      probedAt = now().getTime();
      try {
        await this.accessToken();
      } catch {
        // accessToken() has already recorded REVOKED; any other failure leaves CONNECTED.
      }
    },
    /** Revoke at Google, then delete the token either way (data-model.md § Disconnect). */
    async disconnect() {
      let revokedAtGoogle = true;
      const { enc } = row();
      if (enc) await oauth.revoke(refreshToken()).catch(() => (revokedAtGoogle = false));
      clear();
      return { revokedAtGoogle };
    },
    /** The app-created root folder, tracked by ID; kept across reconnects (metadata, not a credential). */
    knownRootFolderId: () => row().root,
    setRootFolderId: (id: string) => db.prepare('UPDATE google_connection SET root_folder_id = ? WHERE id = 1').run(id),
  };
}

export type GoogleConnection = ReturnType<typeof createGoogleConnection>;
