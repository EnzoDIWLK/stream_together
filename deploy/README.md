# Deploying Lamplight

One small server runs everything: the site, the realtime service, the TURN relay and HTTPS.

## Where to host it

For a couple between mainland China and Europe, pick a VPS in **Hong Kong, Tokyo or Singapore**:
they reach both sides well and need no ICP licence (hosting inside mainland China does).
Plans with a "CN2 GIA" or "premium China route" line usually give the most stable path into
mainland China. Before paying for a year, ping the provider's test IP from both of your homes.

1 vCPU, 1 GB RAM is enough: films never pass through the server, only play/pause messages and,
when a direct connection is impossible, the video call (about 1–2 Mbit/s per direction).

## Steps

1. Point your domain's A record to the server's public IP.
2. Open the firewall: TCP 80 and 443, UDP 443, TCP and UDP 3478, TCP 5349, UDP 49160–49400.
3. Install Docker, copy this repository to the server, then:

   ```sh
   cd deploy
   cp .env.example .env    # set DOMAIN, PUBLIC_IP, TURN_SECRET and ROOM_TICKET_SECRET (openssl rand -hex 32 each)
   docker compose --env-file .env up -d --build
   ```

4. Caddy gets the HTTPS certificate on its own. coturn reuses it for TURN over TLS (port 5349);
   if coturn started before the certificate existed, run `docker compose restart coturn` once.

## Backups

Accounts and couple data are one SQLite file in the `lamplight_data` volume; uploaded films are in
its `media` folder (large, and easy to upload again, so you may leave them out). Back the database up daily,
for example with a cron job that copies it safely while the site runs:

```sh
docker compose exec web node -e "require('node:sqlite'); new (require('node:sqlite').DatabaseSync)('/app/data/lamplight.db').exec(\"VACUUM INTO '/app/data/backup.db'\")"
docker compose cp web:/app/data/backup.db ./lamplight-$(date +%F).db
```

## Check it

- `https://DOMAIN` shows the site; `https://DOMAIN/rt/health` answers `ok`.
- Test the TURN relay with the [Trickle ICE page](https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/):
  you should see `relay` candidates. Credentials come from the realtime service and change every
  12 hours, so copy a pair from the browser's developer tools (WebSocket `welcome` message).

## Why no Google STUN

`stun.l.google.com` is blocked in mainland China, so the realtime service only hands out your own
STUN and TURN addresses. Fonts are self-hosted for the same reason.
