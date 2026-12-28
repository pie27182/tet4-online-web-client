# Deploy the web client

Give players one link, for example **https://play.example.org**. They open it in a browser,
create an account or sign in, and pick a nickname on the first visit. The client chooses a
channel. The same account works in the desktop launcher.

| Connection | Where it goes |
|---|---|
| Browser | HTTPS and WebSockets on TCP 443, including the lobby and every game |
| Caddy | HTTP to `127.0.0.1:3000` on this machine |
| `serve.py` | Local TCP to the account service, directory and channels of tet4-server |

Use the stock server without `--web`. Keep the bridge on loopback. A number in a path like
`/ws/15002` selects a service through port 443. The browser never opens a socket to port 15002.

## One machine, browser players only

These commands assume a fresh Debian 13 host. Run them as root. Point the DNS A record of
`play.example.org` to the machine and replace that name everywhere below. Publish an AAAA record
only if IPv6 works. Allow TCP 80 and 443 in the host and provider firewalls. Keep SSH access.
Leave the game ports and port 3000 private.

### 1. Install

```sh
apt-get update
apt-get install git python3 python3-pil python3-aiohttp caddy
useradd --system --create-home --home-dir /var/lib/tet4 --shell /usr/sbin/nologin tet4
git clone https://github.com/pie27182/tet4-server.git /opt/tet4-server
git clone https://github.com/pie27182/tet4-online-web-client.git /opt/tet4-online-web-client
cd /opt/tet4-online-web-client
python3 convert.py /path/to/folder/containing/Tet4.exe
```

Give the converter the directory with `Tet4.exe`, `HgKor3.dll`, `Tet4` and `common`.
Keep the original files outside `site`. Only serve game assets you have permission to share.
The converter writes `site/game`. The two checkouts must be siblings so the bridge can import
the server's modules. Use the same version of those modules as the running server.

### 2. Run the game server

If you already run a public desktop server, keep its database and service and read
[Desktop players too](#desktop-players-too) before continuing with step 3.

Save as `/etc/systemd/system/tet4.service`.

```ini
[Unit]
Description=Tet4 game server

[Service]
User=tet4
WorkingDirectory=/opt/tet4-server
ExecStart=/usr/bin/python3 -m tet4server --db /var/lib/tet4/tet4.db
Restart=on-failure
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=/var/lib/tet4
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
```

The default bind address is loopback. With `--db`, accounts and records survive restarts.

### 3. Run the web client

Save as `/etc/systemd/system/tet4-web.service`. Use just the hostname for `--domain`.

```ini
[Unit]
Description=Tet4 browser client
After=tet4.service
Wants=tet4.service

[Service]
DynamicUser=yes
WorkingDirectory=/opt/tet4-online-web-client
ExecStart=/usr/bin/python3 -B serve.py --domain play.example.org
Restart=on-failure
NoNewPrivileges=yes
ProtectSystem=strict
PrivateTmp=yes
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

For several channels add the same `--channels 2` (or your count) to both services.

```sh
systemctl daemon-reload
systemctl enable --now tet4 tet4-web
curl -fI http://127.0.0.1:3000/
```

### 4. Serve HTTPS

On a new machine replace the default demo site in `/etc/caddy/Caddyfile` with this block.
On an existing proxy keep other sites and make sure only one proxy owns ports 80 and 443.

```caddyfile
play.example.org {
    reverse_proxy 127.0.0.1:3000
}
```

```sh
caddy validate --config /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy
curl -fI https://play.example.org/
```

Caddy obtains and renews the certificate, redirects HTTP and forwards WebSocket upgrades.
Keep the original Host and Origin headers. A different origin will be refused.

## Desktop players too

Use the [server's public setup](https://github.com/pie27182/tet4-server/blob/main/docs/DEPLOY.md)
with `--host 0.0.0.0`, the public address, database and TLS certificate. The account service
must accept loopback connections and its certificate must cover the hostname in `--domain`.
Add **`--accounts-tls`** to the web service's ExecStart so it verifies that certificate over
loopback. Leave this flag off for step 2's plain local account service.

Desktop players also need TCP 10455 for accounts, 15000 for the directory and 15001–15002
for channel one, then two more ports per channel. They use the desktop launcher and original
game files. Web players still use just the link.

If Certbot already uses port 80 in standalone mode, switch its renewal to DNS validation or
webroot before starting Caddy. For webroot, create `/var/www/acme`, add this second block to
the Caddyfile, reload Caddy and configure Certbot's webroot to be `/var/www/acme`.

```caddyfile
http://play.example.org {
    handle /.well-known/acme-challenge/* {
        root * /var/www/acme
        file_server
    }
    handle {
        redir https://play.example.org{uri} permanent
    }
}
```

Keep the server's deploy hook for its copy of the certificate. Check renewal with
`certbot renew --dry-run`.

## Check and maintain

Open the public link in two browser profiles. Register different accounts, create a room,
join and play. Developer tools should show status 101 for the WebSockets under `/ws/`.

| Symptom | Check |
|---|---|
| 502 | `systemctl status tet4 tet4-web caddy`, the loopback ports and account TLS settings |
| 403 on a WebSocket | The HTTPS hostname must match `--domain` exactly |
| Missing pictures | Check `/game/lobby.pack` and read permissions on `site/game` |
| Only some rooms work | Both services must have the same channel count |
| Several users hit the login limit | The stock server sees all web logins from loopback and shares the failed-login limit across them |

Use `journalctl -u tet4 -u tet4-web -u caddy -n 50` for startup errors. Keep debug packet
logging off in production. Back up the SQLite database before updates. Pull each checkout
with `git pull --ff-only`, repeat conversion if the asset list changed, then restart
`tet4` and `tet4-web` between games. Reload the page after updating.
