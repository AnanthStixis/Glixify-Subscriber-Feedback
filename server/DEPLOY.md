# Deploy Glixify Feedback (Docker, no compose)

The app container talks to a PostgreSQL server on another machine (10.0.0.15).
Port **8006** is used for the app (8004 is stixis-feedback). Check it is free:

```bash
ss -ltn | grep 8006      # no output = free
```

## 1. Database (one time, on the Postgres server)

Create a dedicated database and user for this app (do not reuse another app's login):

```sql
CREATE USER glixify_app WITH PASSWORD 'change_me';
CREATE DATABASE glixify_feedback OWNER glixify_app;
```

`pg_hba.conf` on the DB server must allow the Docker host, e.g.
`host glixify_feedback glixify_app <docker-server-ip>/32 scram-sha-256`, then reload Postgres.
Tables are created automatically when the container starts.

## 2. Configure (on the Docker server, from the repo root)

```bash
cp server/.env.docker.example server/.env
nano server/.env          # PGHOST=10.0.0.15, PGUSER, PGPASSWORD, PGDATABASE; keep PORT=8006
```

## 3. Deploy / redeploy (from the repo root)

```bash
git pull
docker stop glixify-feedback && docker rm glixify-feedback
docker build -t glixify-feedback server
docker run -d --name glixify-feedback --restart unless-stopped -p 8006:8006 --env-file server/.env glixify-feedback
```

(First ever deploy: the `docker stop` line prints "No such container" - ignore it.)

## 4. Check

```bash
docker logs -f glixify-feedback     # "Schema ready." then "Listening on http://localhost:8006"
docker ps --filter name=glixify-feedback   # STATUS becomes (healthy)
curl http://localhost:8006/api/health
```

- Form:      `http://<server>:8006/`
- Dashboard: `http://<server>:8006/admin`  (**no password**, so restrict access: firewall / VPN / reverse-proxy auth)

Optional sample data: `docker exec glixify-feedback node src/seedSample.js`  /  remove with `... --remove`.
