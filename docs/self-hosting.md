# Self-hosting and operations

Detailed configuration, deployment, backup, upgrade, and architecture reference for Pageslop. For initial local setup, see [README.md](../README.md#quick-start).

## Running on a server

The app is published on `127.0.0.1:3847` by default, so it is reachable only from the host itself. Put a reverse proxy with HTTPS in front of it (Caddy, nginx, Traefik, or Cloudflare Tunnel), and set `BETTER_AUTH_URL` in `.env` to the public URL, for example `https://links.example.com`.

Sign-in requires HTTPS. The session cookie is marked `Secure`, which browsers accept over plain HTTP only on `localhost`. To bind the app directly to another interface, set `PAGESLOP_BIND` (and optionally `PAGESLOP_PORT`) in `.env`.

Auth rate limiting keys on the client IP, read from `TRUSTED_IP_HEADER` (default `x-forwarded-for`). Set it to the header your proxy writes, such as `cf-connecting-ip` behind Cloudflare or `x-real-ip` behind nginx. If you expose the app port without a proxy that overwrites that header, set `TRUSTED_IP_HEADER=none`; otherwise clients can spoof an IP header and bypass sign-in rate limits. For multi-hop `x-forwarded-for` chains, list your proxy IPs or CIDR ranges in `TRUSTED_PROXIES`.

A minimal Caddyfile:

```caddyfile
links.example.com {
    reverse_proxy 127.0.0.1:3847
}
```

## Services

| Service | Port | Description |
| --- | --- | --- |
| `app` | `3847` on `127.0.0.1` | Next.js web server; applies database migrations on start |
| `worker` | none | Background jobs: scraping, enrichment, uptime monitoring, bookmark import |
| `db` | none (compose network only) | PostgreSQL 16, data stored in `./data/postgres` |

The worker runs Chromium inside its sandbox using the seccomp profile in `chromium-seccomp.json`.

## Full configuration reference

Settings live in `.env` (read by `app` and `worker`) and `.env.db` (read only by `db`). See [.env.example](../.env.example) and [.env.db.example](../.env.db.example) for inline comments on every value.

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (`pageslop_app` non-superuser role) |
| `DATABASE_URL_DIRECT` | Direct PostgreSQL connection string (for `pg-boss` `LISTEN`/`NOTIFY`) |
| `BETTER_AUTH_URL` | Public URL of the app, with no trailing slash (for example `https://links.example.com`) |
| `BETTER_AUTH_SECRET` | Session and email-token signing secret, at least 32 random characters (`openssl rand -base64 32`) |
| `ENCRYPTION_KEY` | 64 hex characters for AES-256-GCM encryption of stored API keys (`openssl rand -hex 32`) |
| `TRUSTED_IP_HEADER` | Comma-separated header(s) holding the client IP for auth rate limiting (default `x-forwarded-for`; `none` trusts no header) |
| `TRUSTED_PROXIES` | Comma-separated proxy IPs/CIDRs trusted when resolving a multi-hop `x-forwarded-for` chain |
| `PAGESLOP_BIND` | Address Docker Compose publishes the app on (default `127.0.0.1`) |
| `PAGESLOP_PORT` | Host port for the app (default `3847`) |
| `SMTP_HOST` | SMTP server. Leave empty to log verification and reset links in `docker compose logs app` |
| `SMTP_PORT` | SMTP port (default `465`) |
| `SMTP_SECURE` | `true` for implicit TLS, `false` for STARTTLS (default `true` on port `465`) |
| `SMTP_USER` | SMTP login |
| `SMTP_PASS` | SMTP password or app password |
| `SMTP_FROM` | Sender address, for example `Pageslop <noreply@example.com>` |
| `ANTHROPIC_MODEL` | Anthropic model used when a user saves an API key in Settings (default `claude-haiku-4-5-20251001`) |
| `ALLOW_SIGNUP` | `false` disables new account sign-up server-side (default `true`) |
| `NEXT_PUBLIC_ALLOW_SIGNUP` | `false` hides sign-up links in the UI; inlined at build time, so rebuild after changing (default `true`) |
| `CONTACT_EMAIL` | Contact address shown on the privacy and terms pages |
| `NEXT_PUBLIC_EXTENSION_DOCS_URL` | URL linked from Settings for extension setup (inlined at build time; defaults to the upstream README `#browser-extension` section) |
| `NEXT_PUBLIC_MCP_DOCS_URL` | URL linked from Settings for MCP setup (defaults to `docs/mcp.md` on GitHub) |
| `MAX_PENDING_LINKS` | Maximum links one user may have waiting to be fetched before saves return `429` (default `1000`; bookmark imports are exempt and run one at a time per user) |
| `STASH_EXPIRE_DAYS` | Days before stashed links in `inbox` or `read` state are auto-archived daily at 03:00 UTC (default `14`; never deleted) |
| `POSTGRES_PASSWORD` (`.env.db`) | Bootstrap superuser (`pageslop`) password, applied only when initializing an empty data directory |
| `PAGESLOP_DB_PASSWORD` (`.env.db`) | Password for the `pageslop_app` role; must match `DATABASE_URL` in `.env` |

The privacy and terms pages under `src/app/(legal)/` are a starting point written for a small hosted instance. Review them if you host Pageslop for other people.

## Updating

```bash
git pull
docker compose up -d --build
```

Schema migrations in `drizzle/` are applied automatically when the `app` container starts.

### Cleaning up pre-2026-10-23 non-HTTP links

Versions before 2026-10-23 allowed saving links with any URL scheme (`javascript:`, `data:`, and so on). The app no longer opens them, but older rows can remain in the database. List and delete them with:

```bash
docker compose exec db psql -U pageslop pageslop -c "select id, url from links where url !~* '^https?://'"
docker compose exec db psql -U pageslop pageslop -c "delete from links where url !~* '^https?://'"
```

Outside Docker, `node --env-file=.env src/lib/db/scripts/non-http-links.mjs` lists them and `--delete` deletes them.

## Backups and restore

All persistent state lives in PostgreSQL (`./data/postgres`) and the `screenshots` Docker volume.

Dump the database:

```bash
docker compose exec db pg_dump -U pageslop pageslop > pageslop-$(date +%F).sql
```

To restore into an empty `pageslop` database, start `db` alone, load the SQL dump, then bring the full stack up:

```bash
docker compose up -d db
docker compose exec -T db psql -U pageslop pageslop < pageslop-YYYY-MM-DD.sql
docker compose up -d
```

## Architecture

Tech stack: Next.js 16 (App Router), PostgreSQL 16 with Drizzle ORM, Better Auth (email and password), `pg-boss` for background jobs, Puppeteer/Chromium for screenshots, Tailwind CSS with shadcn/ui, and Docker Compose.

```text
                    ┌─────────────┐
                    │   Browser   │
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │   Next.js   │ ← API routes + SSR
                    │   (app)     │
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
       ┌──────▼──────┐ ┌───▼───┐ ┌──────▼──────┐
       │ PostgreSQL  │ │pg-boss│ │  Anthropic  │
       │   (data)    │ │(queue)│ │  API (BYOK) │
       └─────────────┘ └───┬───┘ └─────────────┘
                           │
                    ┌──────▼──────┐
                    │   Worker    │ ← scrape, enrich,
                    │             │   monitor, import
                    └─────────────┘
```

All outbound requests made by the worker (including Chromium) pass through an SSRF guard (`src/lib/net/`) that blocks non-HTTP(S) schemes, ports other than 80 and 443, and private, loopback, link-local, CGNAT, multicast, or cloud metadata addresses.

See [ARCHITECTURE.md](../ARCHITECTURE.md) for the generated module ownership registry.
