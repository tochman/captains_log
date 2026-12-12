# Step-by-step server setup

This guide takes you from a new Hetzner Cloud server to a running Captain's Log API behind HTTPS. Follow the parts in order. Do not skip a verification step just because a command completed without an error.

**Important status note:** the Docker image has now been built and the service started successfully on the target server. That verifies the container build and basic startup, but it does not by itself verify Google sign-in, Google Drive/Docs writes, AI-provider calls, Android App Links, backups or recovery. Those are separate checks below.

**Where commands run**

- **YOUR COMPUTER** means the Mac/Linux computer you use to administer the server. Do not type these commands into the SSH session.
- **SERVER** means the Ubuntu terminal after `ssh root@SERVER_IP`. The prompt normally ends in `#` when logged in as root.
- **BROWSER** means the Hetzner, DNS-provider or Google Cloud website.
- **ANDROID BUILD COMPUTER** means the computer with JDK 21, Android SDK, Node.js and the project checkout. It may be your normal computer.

If a command fails, stop at that step and keep the complete error output. You may share error messages and redacted logs, but never share passwords, OAuth client secrets, API keys, access/refresh tokens, the contents of `server.env`, or `BLOB_KEY`.

**Placeholders used below**

| Placeholder | Replace with |
|---|---|
| `SERVER_IP` | the server's IPv4 address from the Hetzner console, e.g. `95.217.12.34` |
| `log.yourdomain.se` | your subdomain |

Each part now states where it runs. A common source of confusion: installing or updating npm on your computer does not change the npm version inside the Docker image. Docker build commands run on the SERVER, and use the Node/npm version in `deploy/Dockerfile`.

---

## Part 1: Your SSH key (your computer)

An SSH key is a pair of files. The **private** key (`~/.ssh/id_rsa` or `~/.ssh/id_ed25519`) never leaves your computer. The **public** key (the same name ending in `.pub`) is given to Hetzner, which puts it on the server; your computer then proves it holds the private key, with no password.

Check whether you have one:

```sh
ls ~/.ssh/*.pub
```

If nothing is listed, create one (press Enter to accept the default file; a passphrase is optional but recommended):

```sh
ssh-keygen -t ed25519
```

Show the public key and copy the whole line (in most Linux terminals: select it, then **Ctrl+Shift+C**):

```sh
cat ~/.ssh/id_ed25519.pub     # or ~/.ssh/id_rsa.pub
```

It is one long line starting with `ssh-ed25519 AAAA…` or `ssh-rsa AAAA…`.

## Part 2: Create the server (Hetzner Cloud Console)

At https://console.hetzner.cloud open your project and click **Add Server**:

1. **Location**: Helsinki, Falkenstein or Nuremberg (EU).
2. **Image**: Ubuntu 24.04.
3. **Type**: the smallest shared x86 type (the CX line) is enough.
4. **Networking**: keep public IPv4 and IPv6.
5. **SSH keys**: **Add SSH key**, paste the line from Part 1, give it a name, make sure it is ticked.
6. **Volumes**: skip here; Part 5 adds one.
7. **Backups**: leave off for now (an open owner decision, see README.md).
8. **Name**: e.g. `captains-log`. Click **Create & Buy now**.

**If the server already exists without your key** (the usual reason SSH says `Permission denied`), Hetzner emailed you a root password. Either delete the server and create it again with the key, or, from your computer:

```sh
ssh-copy-id root@SERVER_IP     # enter the emailed password; you may be asked to set a new one first
```

## Part 3: Log in with SSH (your computer)

```sh
ssh root@SERVER_IP
```

The first time it asks `Are you sure you want to continue connecting (yes/no)?`: type `yes`. When the prompt looks like `root@captains-log:~#` you are on the server. `exit` logs out.

| Message | Cause and fix |
|---|---|
| `Permission denied (publickey)` | The key is not on the server: see the end of Part 2. |
| `Connection timed out` | Wrong IP, or port 22 is blocked: check the IP and the firewall (Part 4). |
| `REMOTE HOST IDENTIFICATION HAS CHANGED` | The server was recreated on the same IP: `ssh-keygen -R SERVER_IP`, then try again. |
| `Enter passphrase for key` | Your key has a passphrase: type it (nothing is shown while typing, which is normal). |

For details on a failure: `ssh -v root@SERVER_IP`, and look at the last 20 lines.

## Part 4: Firewall (Hetzner Console)

**Firewalls → Create Firewall**, inbound rules:

| Protocol | Port | Why |
|---|---|---|
| TCP | 22 | SSH |
| TCP | 80 | HTTP: Caddy needs it to obtain the certificate |
| TCP | 443 | HTTPS |
| UDP | 443 | HTTP/3 |

Under **Apply to** choose your server, then **Create Firewall**.

## Part 5: Data volume (Hetzner Console, then the server)

In the console: **Volumes → Create Volume**: 10 GB, the same location as the server, attach to your server, format **ext4**, mount **Manual**.

On the server, find the volume's name:

```sh
ls /dev/disk/by-id/ | grep HC_Volume
```

It prints something like `scsi-0HC_Volume_101234567`. Use **your** name in place of that one below:

```sh
mkdir -p /mnt/captains-log-data
echo "/dev/disk/by-id/scsi-0HC_Volume_101234567 /mnt/captains-log-data ext4 discard,nofail,defaults 0 0" >> /etc/fstab
systemctl daemon-reload
mount -a
df -h /mnt/captains-log-data        # should show about 9.8G mounted on that path
chown 1000:1000 /mnt/captains-log-data
chmod 700 /mnt/captains-log-data
```

The `/etc/fstab` line mounts the volume again after every reboot.

## Part 6: Prepare the server

```sh
apt update && apt -y upgrade
apt -y install git curl ca-certificates unattended-upgrades dnsutils nano
dpkg-reconfigure -plow unattended-upgrades    # answer "Yes": security updates install automatically
curl -fsSL https://get.docker.com | sh        # Docker's official install script
docker compose version                        # should print a version
```

If `apt upgrade` asks about a configuration file, press Enter to keep the current one. If it says a restart is needed: `reboot`, wait a minute, and log in again.

## Part 7: Point the subdomain at the server (your domain provider)

In your domain provider's DNS settings add one record:

| Field | Value |
|---|---|
| Type | `A` |
| Name / Host | only the subdomain part, e.g. `log` |
| Value / Points to | `SERVER_IP` |
| TTL | 300, or the default |

- On **Cloudflare**, set it to **DNS only** (grey cloud), or Caddy cannot get its certificate.
- Leave out an AAAA (IPv6) record for now: a wrong one is a common cause of certificate failures.

Check from your computer (minutes to an hour after saving):

```sh
dig +short log.yourdomain.se      # done when it prints SERVER_IP
```

## Part 8: Google Cloud and the owner account (BROWSER)

Use the Google account that should own the journal and be the only account allowed to sign in. Keep the Google Cloud project ID, OAuth Client ID and `OWNER_GOOGLE_SUB` separate: they are three different values.

At https://console.cloud.google.com, signed in with the Google account whose Drive will hold the journal:

1. **Project**: project picker at the top → **New project** → name it `Captains Log` → select it.
2. **APIs**: **APIs & Services → Library** → enable **Google Docs API** and **Google Drive API**.
3. **Consent screen** (**Google Auth Platform**, or **OAuth consent screen** in older layouts): user type **External**; app name `Captain's Log`; your email as support and contact; under **Audience → Test users** add your own Gmail address.
4. **Clients → Create client**, type **Web application**. Under **Authorized redirect URIs** add both:
   - `https://log.yourdomain.se/api/auth/signin/callback`
   - `https://log.yourdomain.se/api/auth/google/callback`

   **Create**, then save the **Client ID** and **Client secret** in a password manager.

**Find `OWNER_GOOGLE_SUB` (the owner allow-list value)**

This is the long numeric Google account identifier returned by Google's UserInfo endpoint. It is **not** your email address, Google Cloud project ID, OAuth Client ID or OAuth Client secret.

1. Open https://developers.google.com/oauthplayground.
2. In the left-hand list open **Google OAuth2 API v2**.
3. Select the scope `https://www.googleapis.com/auth/userinfo.profile`, then click **Authorize APIs**.
4. Sign in with the exact Google account you selected above and approve the request.
5. Click **Exchange authorization code for tokens**.
6. In **Request URI**, enter `https://www.googleapis.com/oauth2/v2/userinfo`, then click **Send the request**.
7. In the JSON response, find the field named `id`. Copy only its value. For example, if the response contains `"id": "104601061602656542997"`, the value to put after `OWNER_GOOGLE_SUB=` is `104601061602656542997`.

Do not copy the access token or refresh token from the response. They are credentials. After copying the numeric `id`, revoke the temporary OAuth Playground permission at https://myaccount.google.com/permissions if you do not need it any longer.

## Part 9: Create the server secrets file (SERVER)

Run these commands in the SSH session as `root`:

```sh
mkdir -p /etc/captains-log
chmod 700 /etc/captains-log
```

Clone the repository only if it is not already present. If `/opt/captains-log` already exists, do **not** run `git clone` again:

```sh
if [ ! -d /opt/captains-log/.git ]; then
  git clone https://github.com/tochman/captains_log.git /opt/captains-log
else
  echo "Repository already exists at /opt/captains-log; keeping it."
fi
```

Create the secrets file from the template. This command is for the first setup only. If the file already exists, do not overwrite it; edit the existing file instead:

```sh
if [ ! -f /etc/captains-log/server.env ]; then
  cp /opt/captains-log/deploy/server.env.example /etc/captains-log/server.env
else
  echo "Secrets file already exists; not overwriting it."
fi
chmod 600 /etc/captains-log/server.env
openssl rand -base64 32
```

Copy the output from `openssl rand` into your password manager as the recovery copy of `BLOB_KEY`. Then open the file:

```sh
nano /etc/captains-log/server.env
```

In nano, move with the arrow keys. Paste using your terminal's paste shortcut (often **Ctrl+Shift+V** on Linux, **Cmd+V** on macOS). Do not paste the secrets into chat or a GitHub issue. Fill in:

| Line | Value |
|---|---|
| `PUBLIC_URL=` | The complete public origin, e.g. `https://log.yourdomain.se`. No trailing slash. It must match the domain used in Google OAuth and the Android build. |
| `OWNER_GOOGLE_SUB=` | The numeric `id` value from the UserInfo response in Part 8. Not an email or client ID. |
| `BLOB_KEY=` | The fresh output from `openssl rand -base64 32`. Keep a secure offline copy; do not generate a new value when updating the app. |
| `GOOGLE_CLIENT_ID=` | The Web application OAuth Client ID from Google Cloud. |
| `GOOGLE_CLIENT_SECRET=` | The matching OAuth Client secret. Treat it as a password. |
| `ANDROID_CERT_SHA256=` | SHA-256 fingerprint of the certificate used to sign the release APK (instructions below). |
| `JOURNAL_STORE=` | Keep the template value `google` for the Google Docs journal store. |
| `PROVIDERS=` | Keep the template value `vendor` for real OpenAI transcription and Anthropic composition. |
| `OPENAI_API_KEY=` | API key from the OpenAI project you intend to use. Required when `PROVIDERS=vendor`. |
| `ANTHROPIC_API_KEY=` | API key from the Anthropic account you intend to use. Required when `PROVIDERS=vendor`. |
| `OWNER_TIMEZONE=` | Keep `Europe/Stockholm` unless the journal owner uses another time zone. |

The fingerprint is public, not a secret. For the release key in use on 2026-12-12 it is:

```text
6D:63:6C:DC:4B:B6:3C:89:FC:77:72:CF:D3:A2:93:34:7F:ED:EC:94:0A:9A:53:A3:64:4C:B8:60:CD:2F:C6:A6
```

If the key ever changes, read the new one from a release APK on the build machine: `apksigner verify --print-certs app-release.apk` (written without colons; add them in pairs and use capitals), or `keytool -list -v -keystore ~/.config/captains-log/release.jks`.

If your OpenAI project was created in the **Europe** region, add or uncomment `OPENAI_BASE_URL=https://eu.api.openai.com/v1`. Only do this for a Europe-region project; otherwise leave the template setting commented out. Save with **Ctrl+O**, press Enter, then exit with **Ctrl+X**.

Check the file permissions without displaying its contents:

```sh
stat -c '%a %U:%G %n' /etc/captains-log/server.env
```

Expected: `600 root:root /etc/captains-log/server.env`. Do not use `cat` to print the secrets file into a terminal transcript or chat.

**Keep the `BLOB_KEY` copy safe**: without it, nothing pending on the server can be read after a restore.

## Part 10: Start and check the services (SERVER)

First confirm that the repository, secrets file and data-volume mount exist. These commands do not display secret values:

```sh
test -d /opt/captains-log/.git && echo "Repository: OK"
test -f /etc/captains-log/server.env && echo "Secrets file: OK"
df -h /mnt/captains-log-data
```

The `df` output must show the Hetzner Volume mounted at `/mnt/captains-log-data`. If it shows only the server's root filesystem, stop and fix the mount before starting Captain's Log. Otherwise data may be written to the server disk instead of the persistent volume.

Set the domain Caddy will serve. Replace the example with your actual subdomain:

```sh
cd /opt/captains-log
echo 'DOMAIN=log.yourdomain.se' > deploy/.env
```

Build and start the services:

```sh
docker compose -f deploy/compose.yaml up -d --build
```

Check the state and recent logs:

```sh
docker compose -f deploy/compose.yaml ps
docker compose -f deploy/compose.yaml logs server --tail 50
docker compose -f deploy/compose.yaml logs caddy --tail 50
```

Both containers should show as running/up. The server should not be repeatedly restarting or reporting a configuration error. On the first start, Caddy may need a short time to obtain its HTTPS certificate.

Now run the public checks from **YOUR COMPUTER**, in a separate terminal (not inside the SSH session):

```sh
curl -I https://log.yourdomain.se/api/privacy
curl https://log.yourdomain.se/.well-known/assetlinks.json
```

Interpret the results:

- `/api/privacy` should return **401 Unauthorized** when called without signing in. That is expected because the endpoint requires an authenticated session. A `502`, connection failure or TLS error is not expected.
- `/.well-known/assetlinks.json` should return JSON containing the Android package name `org.captainslog.app` and the same SHA-256 certificate fingerprint configured in `ANDROID_CERT_SHA256`.
- If HTTPS shows a certificate warning, check that the DNS A record points to this server and that inbound TCP ports 80 and 443 are allowed. Then inspect the Caddy log.

| Symptom | What to check |
|---|---|
| Server log says `Invalid configuration: NAME` | The named setting in `/etc/captains-log/server.env` is missing or invalid. Edit that file, then run `docker compose -f deploy/compose.yaml up -d --build` again. |
| Caddy log shows certificate errors | Confirm DNS with `dig +short log.yourdomain.se`; confirm inbound TCP 80/443 in Part 4. |
| A container keeps restarting | Run `docker compose -f deploy/compose.yaml logs server --tail 100` and inspect the first error before the restart. |
| `curl` returns 502 | Caddy is reachable but cannot get a response from the server. Check the server container state and server logs. |
| `curl` cannot connect or reports TLS failure | Check DNS, firewall and Caddy certificate logs. |

## Part 11: Build and install the Android app (ANDROID BUILD COMPUTER)

Do this on the computer that has the Android build tools installed. Do not run these commands on the Hetzner server unless you have deliberately installed the full Android toolchain there.

1. Update the local repository checkout to the same code deployed on the server:
   ```sh
   cd /path/to/captains_log
   git pull origin main
   npm ci
   ```
2. Set the API URL to the exact HTTPS domain configured in `PUBLIC_URL`, then build and synchronise the Android project:
   ```sh
   VITE_API_BASE_URL=https://log.yourdomain.se npm run android -w app
   ```
3. Build the signed release APK:
   ```sh
   cd app/android
   ./gradlew assembleRelease -PappLinkHost=log.yourdomain.se
   ```
4. Install it on the connected Android device:
   ```sh
   adb install -r app/build/outputs/apk/release/app-release.apk
   ```
5. Ask Android to verify the App Link and inspect the result:
   ```sh
   adb shell pm verify-app-links --re-verify org.captainslog.app
   adb shell pm get-app-links org.captainslog.app
   ```
   The domain should be shown as **verified**. If it is not, compare the domain, package name and signing-certificate fingerprint in `assetlinks.json` with the installed APK. The signing key used for this APK must be the same key whose fingerprint is configured on the server.

## Updating the server later (SERVER)

Run this in the SSH session. It fetches the latest committed code, rebuilds the server image and recreates containers if needed:

```sh
cd /opt/captains-log
git pull origin main
docker compose -f deploy/compose.yaml up -d --build
docker compose -f deploy/compose.yaml ps
```

If a native Node dependency or Docker base-image change causes a cached build to fail, rebuild the server image without cache:

```sh
docker compose -f deploy/compose.yaml build --no-cache server
docker compose -f deploy/compose.yaml up -d
```

Do not delete `/mnt/captains-log-data`, `/etc/captains-log/server.env`, the Caddy volumes, or the release-signing keystore as part of a routine update. Do not regenerate `BLOB_KEY` during an update.
