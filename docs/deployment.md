# Deployment and configuration

Use one app instance and mount persistent storage at `/data`. The image runs Node as the unprivileged `node` user. The health check at `GET /healthz` executes a SQLite query.

## Configuration

Copy [the environment template](../.env.example) to `.env` for local use. On a hosting platform, supply the values through its secret manager. Generate a signing key with `openssl rand -hex 32`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PIN` | Required | Shared code or passphrase of 4–64 characters. Use at least six digits or a longer passphrase. |
| `SESSION_SECRET` | Random in development | Required in production. Use at least 32 random characters. |
| `SESSION_DAYS` | 30 | Cookie lifetime in days, from 1 to 365. |
| `MAX_FAILS_PER_DAY` | 20 | Global limit on wrong PINs in a rolling 24-hour window. |
| `TRUST_PROXY` | Off | Set to the trusted proxy range or hop count for your topology. Compose sets this for Caddy. |
| `COOKIE_SECURE` | On in production | Use `false` only for local HTTP testing. |
| `PORT` | 3000 | HTTP listener. Keep this aligned with the proxy. |
| `DB_PATH` | `data/house.db` locally, `/data/house.db` in Docker | SQLite database location. |
| `DOMAIN` | Set in Compose | Public hostname that resolves to the Caddy server. |

Changing the PIN or signing secret invalidates existing cookies. A device gets five failed attempts per address in 15 minutes. IPv6 addresses share a limit within a /64. Hitting the daily limit pauses new logins for everyone while signed-in devices retain access. Restarting clears the attempt history.

## Local container

Set `PIN` and `SESSION_SECRET` in `.env` first.

```sh
docker build --pull -t shmuland .
docker run --rm -p 127.0.0.1:3000:3000 --env-file .env \
  -e COOKIE_SECURE=false -v house-data:/data shmuland
```

## Docker Compose with HTTPS

Point the domain at the host and allow ports 80 and 443. Set `DOMAIN`, `PIN` and `SESSION_SECRET` in `.env`, then run the following from the project root.

```sh
docker compose build --pull
docker compose up -d
docker compose ps
```

Caddy handles TLS and proxies requests to the app on the private Compose network. Only Caddy publishes ports.

## Fly.io or another Docker host

Use [fly.toml.example](../fly.toml.example) as a template for an untracked `fly.toml`. Choose an app name, provision a `house_data` volume in the configured region, and set the PIN and signing secret before deploying. For other hosts, mount a volume at `/data`, route HTTPS to port 3000, and configure the proxy and health check.

## Backups and upgrades

Create a consistent SQLite backup while the Compose service is running. Copy it off the host and keep it private.

```sh
docker compose exec app node -e "require('better-sqlite3')('/data/house.db').backup('/data/backup.db')"
docker compose cp app:/data/backup.db ./backup.db
```

Before switching from FastAPI, back up the database and stop the earlier service. Use `PIN`, `SESSION_SECRET` and `DB_PATH` in place of `HOUSE_PASSWORD`, `HOUSE_SECRET` and `HOUSE_DB`. Devices will need to sign in again.

The Node app adds latitude and longitude columns on first use. The map keeps the original `food` room identifier. Earlier kitchen notes without coordinates stay in SQLite and are omitted from the map. The original furniture layout table is preserved. This version uses a fixed furniture arrangement and polling for updates.
