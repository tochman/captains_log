# Deploying Captain's Log (Hetzner VM + Caddy)

This is the setup chosen in [ADR 0001 D2](../docs/adr/0001-stack-hosting-tooling.md): one small Hetzner Cloud VM in the EU, with Docker Compose running the server and Caddy for HTTPS. It serves the API that the Android app talks to; the app itself is built separately and installed on the phone.

> Not tried end to end yet. The image's install-and-start steps were checked outside Docker. The Docker build, Caddy and a real VM are still to be done (see docs/testing.md).

## Layout on the VM

| What | Where | Notes |
|---|---|---|
| Repository checkout | `/opt/captains-log` | `git pull` to update |
| Secrets | `/etc/captains-log/server.env` | `root:root`, mode `0600`, on the root disk. Template: [`server.env.example`](server.env.example) |
| Pending data (SQLite + encrypted blobs) | Hetzner Volume mounted at `/mnt/captains-log-data` | Owned by uid `1000` (the container's `node` user) |
| Caddy certificates | Docker volume `caddy_data` | |
| Domain name | `/opt/captains-log/deploy/.env` with `DOMAIN=log.example.org` | Not secret |

The Volume and the env file are kept apart on purpose. A Volume snapshot holds only ciphertext and metadata, because the `BLOB_KEY` that decrypts it is on the other disk. A full-server backup contains both, so treat one as sensitive.

## First setup

New to servers? [SETUP-GUIDE.md](SETUP-GUIDE.md) walks through the same steps with every click and command: SSH keys and login, the volume, DNS for a subdomain, Google Cloud, the secrets file, and checks.

1. **Create the VM.** Use a Hetzner Cloud server in Helsinki or Falkenstein with Debian 12 or Ubuntu 24.04 and SSH-key login only. Attach a Hetzner Volume, a few GB is plenty, and mount it at `/mnt/captains-log-data`.
2. **Firewall.** Allow inbound TCP 22, 80 and 443, plus UDP 443 for HTTP/3. Use a Hetzner Cloud Firewall, `ufw`, or both.
3. **OS upkeep.** Install `unattended-upgrades` for security updates, and Docker Engine with the Compose plugin.
4. **DNS.** Point an A (and AAAA) record for your domain at the VM.
5. **Data directory.** Run `chown 1000:1000 /mnt/captains-log-data && chmod 700 /mnt/captains-log-data`.
6. **Secrets.** Create `/etc/captains-log/server.env` from the template, then run `chmod 600`.
   - Generate `BLOB_KEY` with `openssl rand -base64 32`. Keep a copy offline: without it, pending items cannot be read after a restore.
   - `PUBLIC_URL` must be `https://<your domain>`.
   - In the Google Cloud console, the OAuth client's redirect URIs must use that origin.
7. **Start.**
   ```sh
   cd /opt/captains-log
   echo "DOMAIN=log.example.org" > deploy/.env
   docker compose -f deploy/compose.yaml up -d --build
   ```
   Caddy gets a certificate on first start. Plain HTTP is redirected to HTTPS, and the server itself sends HSTS.
8. **Check.**
   - `curl -I https://<domain>/api/privacy` should return `401`, because it needs a session.
   - `curl https://<domain>/.well-known/assetlinks.json` should list `org.captainslog.app` and the release certificate's fingerprint.
9. **Google Cloud.**
   - Create an OAuth client of type *Web application*. Its redirect URIs are `https://<domain>/api/auth/signin/callback` and `https://<domain>/api/auth/google/callback`.
   - Enable the Google Docs and Google Drive APIs.
   - Add yourself as a test user on the consent screen.
10. **The app.** Full instructions for building, installing on tablets and phones, and updating are in [DEVICE-GUIDE.md](DEVICE-GUIDE.md). In short, build the release APK against the domain, then install it:
    ```sh
    VITE_API_BASE_URL=https://<domain> npm run android -w app
    (cd app/android && ./gradlew assembleRelease -PappLinkHost=<domain>)
    adb install app/android/app/build/outputs/apk/release/app-release.apk
    adb shell pm verify-app-links --re-verify org.captainslog.app
    adb shell pm get-app-links org.captainslog.app   # <domain>: verified
    ```
    - Signing reads `~/.config/captains-log/release-signing.properties`: `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. The keystore and its passwords never go in the repository.
    - **Keep an offline copy of the keystore.** An installed app can only be updated with the same key. Without it, uninstall and reinstall, which loses only what is on the phone.

## Updating

```sh
cd /opt/captains-log && git pull && docker compose -f deploy/compose.yaml up -d --build
```

Pending items survive restarts: they are on the Volume, and the server resumes them (US3).

## What the containers do and don't do

- **Server:**
  - runs as the non-root `node` user, with a read-only root filesystem, no Linux capabilities and `no-new-privileges`;
  - is reachable only from Caddy, with no host port published;
  - logs content-free JSON lines to stdout (`docker compose logs server`), never journal text, audio, transcripts or tokens.
- **Caddy:** terminates TLS and proxies to the server. It keeps no access log, and its request body limit (27 MB) sits just above the server's 26 MiB upload limit.

## Owner decisions still open

These are not decided by this setup (ADR 0001 D2):

- **Backups and snapshots:** whether to turn on Hetzner Backups (whole server, includes the env file) and/or Volume snapshots, and how long to keep them. Pending recordings and text can sit in snapshots for up to 37 days plus that retention.
- **Weekly text export destination** (US-0306).
- **Monthly cost:** check Hetzner's current price for the chosen server type, Volume size and backups.
- **Provider account checks** before real journaling (ADR 0001 D5): OpenAI ZDR and an EU-region project, Anthropic retention confirmation, and the DPAs.
