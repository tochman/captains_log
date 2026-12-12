# Step-by-step server setup (for a first-time server admin)

This is the detailed version of [README.md § First setup](README.md#first-setup): every click and command, in order, from an empty Hetzner account to a running server on your own subdomain. Do one part at a time and check it before moving on.

> This setup has not been run end to end on a real VM yet (see README.md). If a step fails, keep the error message: the server's logs contain no journal content and are safe to share. Never share passwords, API keys or the `BLOB_KEY`.

**Placeholders used below**

| Placeholder | Replace with |
|---|---|
| `SERVER_IP` | the server's IPv4 address from the Hetzner console, e.g. `95.217.12.34` |
| `log.yourdomain.se` | your subdomain |

Commands in Parts 1, 3, 7 and the final checks in Part 10 run **on your own computer**. Everything else runs **on the server**, after you have logged in.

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

## Part 8: Google Cloud (browser)

At https://console.cloud.google.com, signed in with the Google account whose Drive will hold the journal:

1. **Project**: project picker at the top → **New project** → name it `Captains Log` → select it.
2. **APIs**: **APIs & Services → Library** → enable **Google Docs API** and **Google Drive API**.
3. **Consent screen** (**Google Auth Platform**, or **OAuth consent screen** in older layouts): user type **External**; app name `Captain's Log`; your email as support and contact; under **Audience → Test users** add your own Gmail address.
4. **Clients → Create client**, type **Web application**. Under **Authorized redirect URIs** add both:
   - `https://log.yourdomain.se/api/auth/signin/callback`
   - `https://log.yourdomain.se/api/auth/google/callback`

   **Create**, then save the **Client ID** and **Client secret** in a password manager.

**Your Google account ID (`OWNER_GOOGLE_SUB`)**: the only account the server lets in.

1. Open https://developers.google.com/oauthplayground.
2. In the list on the left open **Google OAuth2 API v2**, tick `https://www.googleapis.com/auth/userinfo.profile`, click **Authorize APIs** and sign in with the same account.
3. Click **Exchange authorization code for tokens**.
4. In **Request URI** enter `https://www.googleapis.com/oauth2/v2/userinfo` and click **Send the request**.
5. The response has `"id": "1043…"`: that long number is your `OWNER_GOOGLE_SUB`.

Afterwards you can remove the Playground's access at https://myaccount.google.com/permissions.

## Part 9: The secrets file (server)

```sh
mkdir -p /etc/captains-log && chmod 700 /etc/captains-log
git clone https://github.com/tochman/captains_log.git /opt/captains-log
cp /opt/captains-log/deploy/server.env.example /etc/captains-log/server.env
chmod 600 /etc/captains-log/server.env
openssl rand -base64 32       # your BLOB_KEY: copy it, and keep a copy in your password manager
nano /etc/captains-log/server.env
```

In nano, move with the arrow keys and paste with **Ctrl+Shift+V**. Fill in:

| Line | Value |
|---|---|
| `PUBLIC_URL=` | `https://log.yourdomain.se` |
| `OWNER_GOOGLE_SUB=` | the number from Part 8 |
| `BLOB_KEY=` | the `openssl rand` output |
| `GOOGLE_CLIENT_ID=`, `GOOGLE_CLIENT_SECRET=` | from Part 8, step 4 |
| `ANDROID_CERT_SHA256=` | the release key's SHA-256 fingerprint (below) |
| `OPENAI_API_KEY=`, `ANTHROPIC_API_KEY=` | your provider keys |

The fingerprint is public, not a secret. For the release key in use on 2026-12-12 it is:

```text
6D:63:6C:DC:4B:B6:3C:89:FC:77:72:CF:D3:A2:93:34:7F:ED:EC:94:0A:9A:53:A3:64:4C:B8:60:CD:2F:C6:A6
```

If the key ever changes, read the new one from a release APK on the build machine: `apksigner verify --print-certs app-release.apk` (written without colons; add them in pairs and use capitals), or `keytool -list -v -keystore ~/.config/captains-log/release.jks`.

If your OpenAI project is in the **Europe** region, also remove the `#` in front of `OPENAI_BASE_URL`. Save with **Ctrl+O**, Enter; exit with **Ctrl+X**.

**Keep the `BLOB_KEY` copy safe**: without it, nothing pending on the server can be read after a restore.

## Part 10: Start and check

On the server:

```sh
cd /opt/captains-log
echo "DOMAIN=log.yourdomain.se" > deploy/.env
docker compose -f deploy/compose.yaml up -d --build
docker compose -f deploy/compose.yaml ps                    # both services "running"
docker compose -f deploy/compose.yaml logs server --tail 30
docker compose -f deploy/compose.yaml logs caddy --tail 30
```

The first build takes a few minutes. Then, from your computer:

```sh
curl -I https://log.yourdomain.se/api/privacy                  # expect HTTP/2 401 (it needs a session)
curl https://log.yourdomain.se/.well-known/assetlinks.json     # expect org.captainslog.app and the fingerprint
```

| Symptom | Fix |
|---|---|
| Server log says `Invalid configuration: NAME` | That line in `server.env` is empty or wrong. Fix it, then run the `up -d --build` command again. |
| Caddy log shows certificate errors | DNS does not point at the server yet (`dig`, Part 7), or port 80 is blocked (Part 4). |
| A container keeps restarting | `docker compose -f deploy/compose.yaml logs server --tail 50` shows why. |

## Part 11: The app

When both checks pass, build and install the release app against the subdomain: README.md § First setup, step 10.

## Updating later

```sh
cd /opt/captains-log && git pull && docker compose -f deploy/compose.yaml up -d --build
```
