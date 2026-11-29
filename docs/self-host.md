# Self-hosting Trevana Family

Run Trevana on your own machine (a home server, a NAS, a spare PC) for yourself, your family, or testing. It's the same app as the hosted version, in four containers, with a "self-hosted" mode that makes payments, email, and texts optional.

## What you need

- Docker with Compose.
- **HTTPS** at a real name. Installing to the home screen, notifications, and the sign-in cookie only work over HTTPS, so a plain `http://192.168.x.x` won't do. Two easy ways:
  - **Tailscale** (`tailscale serve`): HTTPS on your private tailnet with a valid certificate, nothing open to the internet. Best for you and your family.
  - **Cloudflare Tunnel**: a public address, no ports opened on your router. Needed for anything that calls back into the API (Stripe's webhook, Twilio's STOP replies).
- About 1 GB of RAM, and a little disk for the database and photos.

## Setup

1. Settings:

   ```sh
   cp deploy/selfhost/.env.example deploy/selfhost/.env
   ```

   Fill in `PUBLIC_URL` and `PHOTOS_URL` (step 3 decides them), and three secrets, each made with
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`:
   `JWT_SECRET`, `POSTGRES_PASSWORD`, `STORAGE_SECRET`. Never commit `.env` (git ignores it).

2. Start it (the first build takes a few minutes):

   ```sh
   docker compose -f deploy/selfhost/docker-compose.yml up -d --build
   curl http://127.0.0.1:8080/health          # {"status":"ok"}
   ```

   The API applies database migrations every time it starts, creates the photo bucket, runs the background jobs, and builds the public demo family.

3. HTTPS in front of the two ports (`8080`: the app; `9000`: photo storage). Photos need their own address because uploads and photo links are signed for the exact address the browser uses.

   **Tailscale** (on the same machine):

   ```sh
   tailscale serve --bg --https=443  http://127.0.0.1:8080
   tailscale serve --bg --https=8443 http://127.0.0.1:9000
   ```

   Then `PUBLIC_URL=https://<machine>.<tailnet>.ts.net` and `PHOTOS_URL=https://<machine>.<tailnet>.ts.net:8443`.

   **Cloudflare Tunnel:** two public hostnames, e.g. `trevana.example.com` → `http://localhost:8080` and `photos.trevana.example.com` → `http://localhost:9000`. Don't set a custom "HTTP Host Header" on either (photo links are signed for the public name).

   If 443 or 8080/9000 are already used on the machine (another app, the dev containers), set `APP_PORT`/`PHOTOS_PORT` in `.env` and serve other HTTPS ports, e.g. `--https=8443 http://127.0.0.1:8090` and `--https=9443 http://127.0.0.1:9090`, with `PUBLIC_URL=https://<machine>.<tailnet>.ts.net:8443` and `PHOTOS_URL=...:9443`.

   After changing `PUBLIC_URL` or `PHOTOS_URL`, run `up -d` again so the API picks them up.

   **Sharing with people outside your tailnet** (Machines > the machine > Share): a share gives access to that machine on every port, so limit shared users to Trevana's two ports in Access controls, e.g. a grant `{ "src": ["autogroup:shared"], "dst": ["*"], "ip": ["tcp:8443", "tcp:9443"] }`, and make sure no broader rule (such as the default allow-all) also matches shared users.

4. Open `PUBLIC_URL`, sign up, and add Trevana to your home screen.

## What works, and what needs more

| Feature                                                                       | Self-hosted                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The app: chores, scheduling, review, photo proof, rewards, progress, the demo | Works                                                                                                                                                                                                                                     |
| Installing to the home screen, opening offline                                | Works (needs the HTTPS name)                                                                                                                                                                                                              |
| **ntfy notifications**                                                        | Set `NTFY_URL` (ntfy.sh or your own ntfy server, plus `NTFY_TOKEN` if it needs one). Each person turns it on in Notification settings. Works on iPhone without installing Trevana.                                                        |
| Browser notifications                                                         | Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (`pnpm --filter @trevana/api push:keys`; keep them). Your server sends outward to the browsers' push services, so no public address is needed. iPhone: Trevana must be on the Home Screen. |
| Email (sign-in links, the daily summary)                                      | Needs a Resend account with your domain verified (`RESEND_API_KEY`, `EMAIL_FROM`). Without it, the app hides email features: sign in with a password.                                                                                     |
| Free Pro                                                                      | Gift codes (below), no payments needed.                                                                                                                                                                                                   |
| Payments                                                                      | Stripe test mode works (`STRIPE_*`), but Stripe's webhook needs a public address (Cloudflare Tunnel or Tailscale Funnel), or run `stripe listen --forward-to <PUBLIC_URL>/v1/billing/stripe` while testing.                               |
| Texts                                                                         | Twilio (`TWILIO_*`); its STOP/START webhook needs a public address.                                                                                                                                                                       |

Add any of these to `.env`, then `docker compose -f deploy/selfhost/docker-compose.yml up -d`.

## Everyday commands

Run these from the repo root (`dc` stands for `docker compose -f deploy/selfhost/docker-compose.yml`):

```sh
dc logs -f api                                          # what the API is doing
dc exec api node dist/jobs/run-once.js gift-code --days 365 --uses 5 --note "Family"   # free Pro codes
dc exec api node dist/jobs/run-once.js grant-pro <familyId> 2027-12-31                   # Pro for one family
dc exec api node dist/jobs/run-once.js reset-demo                                         # rebuild the demo
git pull && dc up -d --build                            # update to the latest version
```

## Backups

Your data is in two Docker volumes: `trevana_pgdata` (the database) and `trevana_storagedata` (photos). Back up the database regularly:

```sh
dc exec -T postgres pg_dump -U trevana trevana | gzip > trevana-$(date +%F).sql.gz
```

Restore into a fresh stack with `gunzip -c trevana-<date>.sql.gz | dc exec -T postgres psql -U trevana trevana`. Proof photos are deleted 90 days after review anyway, so the photo volume matters less.

## Limits compared with the hosted version

- **It's only up when your machine is.** Daily summaries go out when the server is running; one missed at its time goes out when it's back the same day.
- **Backups and updates are yours.** `git pull && dc up -d --build` updates; the API migrates the database on start.
- **No email without Resend**, so no "forgot password" link: a forgotten password can only be fixed in the database. Keep passwords in a password manager, or add Resend.
- **Callbacks need a public address**: Stripe and Twilio can't reach a tailnet-only server.

## Troubleshooting

- **Photos don't upload or show ("SignatureDoesNotMatch", or a broken image):** `PHOTOS_URL` must be exactly the address the browser uses for photos, and the HTTPS front must keep the original Host header (Tailscale and Cloudflare Tunnel do by default).
- **Signed out after every reload:** open the app at `PUBLIC_URL` itself (the sign-in cookie is set for that address and needs HTTPS).
- **The API won't start:** `dc logs api` lists every missing or unsafe setting.
