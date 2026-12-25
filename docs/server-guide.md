# Server guide: hosting Gongchanjuan

This guide sets up Gongchanjuan on one server that works from both France and mainland China. It
starts with renting the server and ends with backups and updates. It adds detail to
[deploy/README.md](../deploy/README.md); the files it uses are in `deploy/`.

Plan for about an hour the first time.

- [1. What the server does](#1-what-the-server-does)
- [2. Choose a provider](#2-choose-a-provider)
- [3. Test the route before paying for a year](#3-test-the-route-before-paying-for-a-year)
- [4. Rent the server](#4-rent-the-server)
- [5. Point your domain at it](#5-point-your-domain-at-it)
- [6. Secure the server](#6-secure-the-server)
- [7. Install Docker](#7-install-docker)
- [8. Get the code onto the server](#8-get-the-code-onto-the-server)
- [9. Configure and start Gongchanjuan](#9-configure-and-start-gongchanjuan)
- [10. Check that everything works](#10-check-that-everything-works)
- [11. First accounts](#11-first-accounts)
- [12. Backups](#12-backups)
- [13. Updates](#13-updates)
- [14. Everyday operations](#14-everyday-operations)
- [15. Troubleshooting](#15-troubleshooting)

## 1. What the server does

One server runs four containers with Docker Compose:

| Container  | Job                                                                | Ports                                     |
| ---------- | ------------------------------------------------------------------ | ----------------------------------------- |
| `caddy`    | HTTPS for the site; gets and renews the certificate by itself      | TCP 80, 443 · UDP 443                     |
| `web`      | The site, accounts, the SQLite database and uploaded films         | internal only                             |
| `realtime` | Play/pause sync, chat and call signalling, at `https://DOMAIN/rt`  | internal only                             |
| `coturn`   | Relays the video call when the two browsers can't connect directly | TCP/UDP 3478 · TCP 5349 · UDP 49160–49400 |

What goes through the server, and roughly how much:

- **Sync and chat:** a few kilobytes per film.
- **Video call relay:** about 1–2 Mbit/s each way, but only when a direct connection fails, which
  is common between France and China. A two-hour call through the relay is about 3 GB of server
  traffic.
- **Uploaded films:** the whole file is streamed to each viewer. A 2 GB film watched by two people
  is about 4 GB out. Films you each open from your own device cost the server nothing.

The smallest plans (1–2 vCPU, 1–2 GB of memory) are enough. Disk space and the route into China
matter more than CPU.

## 2. Choose a provider

Pick a server in **Hong Kong or Tokyo**: both are reasonably close to France and to mainland China.
A server in mainland China would need an ICP licence, so avoid it.

The route into China matters most. Ordinary routes get slow and lose packets in the Chinese
evening, which is exactly when you'll watch. "CN2 GIA" (China Telecom) and "CMI" (China Mobile)
are premium routes that stay stable.

| Option                                           | Price (December 2026)                                         | Route into China                                                 | Good for                                      |
| ------------------------------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------- |
| **Tencent Cloud Lighthouse**, Hong Kong, Starter | about $6/month (2 vCPU, 2 GB, 40 GB, 20 Mbit/s, 512 GB/month) | Ordinary; an optional paid "Quality Traffic Package" improves it | Starting cheap and testing for a month        |
| **BandwagonHost CN2 GIA-E**                      | about $170/year (2 vCPU, 1 GB, 20 GB, 1 TB/month)             | CN2 GIA on all three Chinese carriers                            | Good route for little money, if it's in stock |
| **DMIT Hong Kong**, Premium, TINY                | about $40/month (1 vCPU, 1 GB, 20 GB, 500 GB/month)           | CN2 GIA + CMI, about 15 ms to Shenzhen                           | The best quality, especially on China Mobile  |

Prices change, so check them on the providers' sites before buying.

How to choose:

- **Start with Tencent Hong Kong for one month.** Do a real film night with a call at about 21:00
  Beijing time. If it's smooth, keep it.
- **If the call or playback stutters on the China side in the evening**, move to BandwagonHost or
  DMIT. Everything below works the same on all three.
- **Match the carrier in China.** CN2 GIA is China Telecom's premium line. If the person in China
  uses China Mobile, DMIT Hong Kong (which also has CMI) is the safer choice.
- **Disk:** at least 40 GB if you plan to upload films. With 20 GB, lower the film limits (see
  [step 9](#9-configure-and-start-gongchanjuan)).

## 3. Test the route before paying for a year

Most providers publish a test IP or a "looking glass" page. From the home in China, in the
evening:

```sh
ping -n 50 TEST_IP        # Windows   (ping -c 50 TEST_IP on Mac/Linux)
```

Look at the average time and the packet loss. Under 100 ms with 0–1 % loss is very good. Over
250 ms or several percent loss will make the call choppy. Run the same test from France.

## 4. Rent the server

When ordering:

- **Region:** Hong Kong (or Tokyo).
- **Operating system:** Ubuntu 24.04 LTS (64-bit).
- **Login:** choose an **SSH key** if the provider offers it. If you don't have one yet, create one
  on your computer:

  ```sh
  ssh-keygen -t ed25519 -C "lamplight"
  ```

  and paste the content of `~/.ssh/id_ed25519.pub` (on Windows:
  `C:\Users\<you>\.ssh\id_ed25519.pub`) into the provider's form.

Write down the server's **public IPv4 address**.

**Tencent Lighthouse only:** it has its own firewall in the web console (**Firewall** tab of the
instance), separate from the server's. Add the rules from [step 6](#6-secure-the-server) there too,
or the call relay won't be reachable.

## 5. Point your domain at it

You need a domain name (for example from Cloudflare, OVH, Gandi or Namecheap, about €10/year).

1. In your domain's DNS settings, add an **A record**: name `@` (or a subdomain such as
   `lamplight`), value = the server's public IP.
2. If you use Cloudflare, set the record to **DNS only** (grey cloud), not proxied. The TURN relay
   needs to reach the server directly, and Cloudflare is often slow from China.
3. Check that it works (this can take a few minutes):

   ```sh
   nslookup lamplight.example.com
   ```

   It should answer with your server's IP.

## 6. Secure the server

Connect from your computer:

```sh
ssh root@SERVER_IP          # or ubuntu@SERVER_IP, depending on the provider
```

Update the system and turn on automatic security updates:

```sh
sudo apt update && sudo apt upgrade -y
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
```

Open only the ports Gongchanjuan needs:

```sh
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw allow 3478
sudo ufw allow 5349/tcp
sudo ufw allow 49160:49400/udp
sudo ufw enable
```

If you signed in with an SSH key, turn off password logins: in `/etc/ssh/sshd_config` set
`PasswordAuthentication no`, then run `sudo systemctl restart ssh`. Keep your current session open
and check that a new `ssh` connection still works before closing it.

**Add swap on 1–2 GB servers.** Building the image needs more memory than running it:

```sh
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 7. Install Docker

```sh
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

Log out and back in, then check:

```sh
docker compose version
```

## 8. Get the code onto the server

The repository is private, so give the server a read-only **deploy key**:

1. On the server, create a key:

   ```sh
   ssh-keygen -t ed25519 -f ~/.ssh/lamplight_deploy -N "" -C "lamplight server"
   cat ~/.ssh/lamplight_deploy.pub
   ```

2. On GitHub, open the repository → **Settings → Deploy keys → Add deploy key**. Paste the key,
   name it "server", and leave **Allow write access** off.
3. Tell the server to use it for GitHub, then clone:

   ```sh
   cat >> ~/.ssh/config <<'EOF'
   Host github.com
     IdentityFile ~/.ssh/lamplight_deploy
   EOF
   git clone git@github.com:EnzoDIWLK/stream_together.git ~/lamplight
   ```

## 9. Configure and start Gongchanjuan

```sh
cd ~/lamplight/deploy
cp .env.example .env
openssl rand -hex 32     # run twice: one value for TURN_SECRET, one for ROOM_TICKET_SECRET
nano .env
```

Fill in `.env`:

| Setting              | What to put                                                                         |
| -------------------- | ----------------------------------------------------------------------------------- |
| `DOMAIN`             | Your domain, for example `lamplight.example.com` (no `https://`)                    |
| `PUBLIC_IP`          | The server's public IPv4 address                                                    |
| `TURN_SECRET`        | The first random value                                                              |
| `ROOM_TICKET_SECRET` | The second random value (must be different)                                         |
| `CONTACT_EMAIL`      | The address shown on the privacy page                                               |
| `ADMIN_EMAILS`       | Your account's email, so you can upload films to the library                        |
| `MAX_FILM_GB`        | Largest film upload. Use `4` on a 20 GB disk                                        |
| `COUPLE_QUOTA_GB`    | Space for films you send each other. Use `8` on a 20 GB disk, `20` on 40 GB or more |

Never commit `.env` or share it: anyone with these secrets can use your relay and open rooms.

Start everything:

```sh
mkdir -p inbox && chmod a+rwx inbox    # where you'll copy big films (see step 14)
docker compose --env-file .env up -d --build
```

The first build takes 5–10 minutes on a small server. Then check that all four containers are
running:

```sh
docker compose ps
```

Caddy gets the HTTPS certificate on its own within a minute. coturn reuses that certificate; if
coturn started before the certificate existed, restart it once:

```sh
docker compose restart coturn
```

## 10. Check that everything works

1. **Site:** open `https://DOMAIN`. You should see the landing page with a valid padlock.
2. **Realtime service:** open `https://DOMAIN/rt/health`. It should say `ok`.
3. **TURN relay:** open the
   [Trickle ICE page](https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/).
   You need a username and password, which change every 12 hours:
   - Sign in on your site, open the movie room, open the browser's developer tools →
     **Network** → **WS** → the `/rt` connection → **Messages**, and find the `welcome` message.
   - Copy one `turn:` URL with its `username` and `credential` into the Trickle ICE page and press
     **Gather candidates**.
   - A line of type **relay** means the relay works.
4. **From China:** open the site from the home in China, on Wi-Fi and on mobile data.

## 11. First accounts

1. Sign up with the email you put in `ADMIN_EMAILS`. **Library** appears in your menu.
2. Invite your partner from Home (**Invite your partner**) and let them join.
3. Do a real test from both countries: a short film, play, pause, seek, a video call, and the same
   over mobile data. The room shows the delay between you.

## 12. Backups

Everything you'd lose is in the `lamplight_data` volume: the database (accounts, plans, watch list,
reviews) and the `media` folder (uploaded films, large, and easy to upload again).

The repository includes a backup script, `deploy/backup.sh`. It copies the database safely while
the site runs, saves it to `~/backups`, and keeps the last 30 days. Try it once:

```sh
~/lamplight/deploy/backup.sh && ls -lh ~/backups
```

Run it every night at 04:00 (server time):

```sh
(crontab -l 2>/dev/null; echo "0 4 * * * $HOME/lamplight/deploy/backup.sh >> $HOME/backup.log 2>&1") | crontab -
```

The automatic deploys below also make a backup before every update.

**Copy backups off the server** too, or losing the server loses them as well. For example, from
your own computer:

```sh
scp 'user@SERVER_IP:~/backups/lamplight-*.db' ./lamplight-backups/
```

Many providers also sell automatic snapshots of the whole server (Tencent Lighthouse includes
some for free), which is a good second layer.

**Restore** a backup (this replaces the current data):

```sh
cd ~/lamplight/deploy
docker compose stop web
docker compose cp ~/backups/lamplight-YYYY-MM-DD-HHMM.db web:/app/data/lamplight.db
docker compose start web
```

Try a restore once, before you need it.

## 13. Updates

### Automatic deploys

Once this is set up, every push to `main` that passes CI goes live on its own, a few minutes
later. The **Deploy** workflow in GitHub's **Actions** tab connects to the server and runs
`deploy/deploy.sh`, which:

1. makes a backup;
2. updates the code to exactly the commit that passed CI;
3. rebuilds and restarts the containers;
4. checks that the site and `/rt/health` answer, and fails (with the logs) if they don't.

Pull requests and other branches are never deployed, and a commit whose CI failed isn't either.

**Set it up once:**

1. On the server, run:

   ```sh
   ~/lamplight/deploy/setup-github-deploy.sh
   ```

   It creates an SSH key that can do nothing but run `deploy.sh` (no shell, no forwarding),
   prints four values, and deletes the private key from the server.

2. On GitHub, open the repository → **Settings → Secrets and variables → Actions → New
   repository secret**, and add the four values it printed, with these exact names:
   `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_SSH_KEY`. For `DEPLOY_SSH_KEY`,
   copy every line, including `-----BEGIN…` and `-----END…`.

   Never paste the private key anywhere else, chat included. If it leaks, run the setup script
   again: it replaces the old key.

3. Try it: **Actions → Deploy → Run workflow** (on `main`). It deploys the latest `main`. The
   first run takes 5–10 minutes because it builds everything.

Without these secrets the Deploy workflow skips itself with a notice, so nothing breaks before
you set it up.

Anyone who can push to `main` can run code on the server this way, since that's what deploying
means. Keep `main` protected: changes go through pull requests.

**If a deploy fails:** open the failed run in the **Actions** tab; the end of the log shows what
went wrong and the last lines of the site's logs. The previous version stops only when the new
containers are built, so a failed build leaves the site running as it was. To go back to an
earlier version, revert the bad commit on GitHub; the revert deploys like any other change.

### Updating by hand

Without automatic deploys, or to deploy the latest `main` from the server itself:

```sh
cd ~/lamplight
git fetch origin main
./deploy/deploy.sh deploy "$(git rev-parse origin/main)"
```

Database changes (migrations) run on their own when the site starts. The site is down for a few
seconds while the containers restart; anyone watching a film stays in sync and reconnects by
itself.

Update the operating system now and then with `sudo apt update && sudo apt upgrade -y`, and
reboot if it asks (`sudo reboot`). The containers start again on their own.

## 14. Everyday operations

### Adding big films with rsync or SFTP

Uploading through the website works and resumes after a dropped connection, but for big library
films a file-transfer tool is even more reliable. Copy films into `~/lamplight/deploy/inbox` on the
server, then add them on the site.

From Mac, Linux or Windows (WSL), `rsync` resumes where it stopped if you run the same command
again:

```sh
rsync --partial --progress "My Film.mp4" ubuntu@SERVER_IP:~/lamplight/deploy/inbox/
```

On Windows without a terminal, use [WinSCP](https://winscp.net): connect with SFTP to the
server's IP as `ubuntu` with your SSH key, open `/home/ubuntu/lamplight/deploy/inbox`, and drag
the film in. It resumes interrupted transfers too.

Then open `/admin` → **Films copied to the server**, check the title and choose **Add to the
library**. Files still being copied show **Still being copied** until they've been untouched for a
minute. Adding a film moves it out of the inbox (a big film can take a minute, since it's copied
into the site's storage).

If **Add to the library** fails, the site may not be allowed to move files out of the folder:
run `chmod a+rwx ~/lamplight/deploy/inbox` (automatic deploys do this for you).

| Task                   | Command (in `~/lamplight/deploy`)                    |
| ---------------------- | ---------------------------------------------------- |
| See what's running     | `docker compose ps`                                  |
| Read the site's logs   | `docker compose logs -f --tail=100 web`              |
| Read the realtime logs | `docker compose logs -f --tail=100 realtime`         |
| Restart one service    | `docker compose restart web`                         |
| Stop everything        | `docker compose down` (data stays in the volumes)    |
| Disk space             | `df -h` and `docker system df`                       |
| Size of uploaded films | `docker compose exec web du -sh /app/data/media`     |
| Monthly traffic        | The provider's console (traffic is what you pay for) |

Shared films expire after 14 days and are removed automatically. Library films stay until an admin
deletes them on `/admin`.

## 15. Troubleshooting

| Problem                                             | What to check                                                                                                                                                     |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The site doesn't load or has no padlock             | `nslookup DOMAIN` gives the server IP; ports 80 and 443 are open in `ufw` **and** in the provider's firewall; `docker compose logs caddy`.                        |
| `/rt/health` fails                                  | `docker compose logs realtime`. "ROOM_TICKET_SECRET must be set" means `.env` is missing it.                                                                      |
| The room says "Connection lost" all the time        | Usually the route from China. Test it ([step 3](#3-test-the-route-before-paying-for-a-year)); consider a CN2 GIA / CMI provider.                                  |
| The call never connects, or only on Wi-Fi           | The relay: no `relay` line in Trickle ICE. Check ports 3478, 5349 and UDP 49160–49400 in both firewalls, and `PUBLIC_IP` in `.env`; `docker compose logs coturn`. |
| coturn logs a missing certificate                   | Caddy hadn't finished yet: `docker compose restart coturn`.                                                                                                       |
| The build stops with "Killed" or runs out of memory | Add swap ([step 6](#6-secure-the-server)) and build again.                                                                                                        |
| Film uploads fail near the end                      | The disk is full (`df -h`). Lower `MAX_FILM_GB` / `COUPLE_QUOTA_GB`, delete films on `/admin` or in the room, or get a bigger disk.                               |
| Uploaded films buffer in China in the evening       | Streaming a film needs several Mbit/s across the border. Use your own copies of the film instead, or a premium-route provider.                                    |
| Everyone gets "Too many attempts" at the same time  | `ADDRESS_HEADER` and `XFF_DEPTH` were changed in `docker-compose.yml`; put them back so each visitor's real address is used.                                      |
