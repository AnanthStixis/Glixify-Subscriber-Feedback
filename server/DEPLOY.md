# Deploy Glixify Feedback (Docker, no compose)

Port **8006** is free in your `docker ps` list (8004 is used by stixis-feedback). Check on the server first:

```bash
ss -ltn | grep 8006      # no output = free
```

Copy the `server/` folder to the Linux server, then from inside it:

```bash
cp .env.docker.example .env      # edit the values (PGPASSWORD etc.)
```

## Deploy / redeploy (same pattern as stixis-feedback)

Postgres installed on the server itself (Option A):

```bash
docker stop glixify-feedback && docker rm glixify-feedback
docker build -t glixify-feedback .
docker run -d --name glixify-feedback --restart unless-stopped -p 8006:8006 --add-host=host.docker.internal:host-gateway --env-file .env glixify-feedback
```

The first time, Postgres must accept connections from Docker: in `postgresql.conf` set
`listen_addresses = '*'` (or include the docker0 IP) and in `pg_hba.conf` add
`host all all 172.16.0.0/12 scram-sha-256`, then restart Postgres.

(First ever deploy: the `docker stop/rm` line prints "No such container" - ignore it.)

## Postgres in its own container instead (Option B, still no compose)

```bash
docker network create glixify-net
docker volume create glixify-pgdata
docker run -d --name glixify-postgres --restart unless-stopped --network glixify-net \
  -v glixify-pgdata:/var/lib/postgresql/data \
  -e POSTGRES_PASSWORD=change_me -e POSTGRES_DB=glixify_feedback postgres:16-alpine

# .env: PGHOST=glixify-postgres  PGPASSWORD=change_me
docker run -d --name glixify-feedback --restart unless-stopped --network glixify-net -p 8006:8006 --env-file .env glixify-feedback
```

## Check

```bash
docker logs -f glixify-feedback     # "Schema ready." then "Listening on http://localhost:8006"
docker ps --filter name=glixify-feedback   # STATUS should become (healthy)
curl http://localhost:8006/api/health
```

- Form:      `http://<server>:8006/`
- Dashboard: `http://<server>:8006/admin`  (**no password**, so restrict access: firewall / VPN / reverse-proxy auth)

The database tables are created automatically on every start (safe to repeat).
Sample data (optional): `docker exec glixify-feedback node src/seedSample.js`  /  remove with `... --remove`.
