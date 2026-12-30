# Deploy on port 443

Players open **https://play.example.org**, create an account or sign in, and choose a nickname on
their first visit. The web client finds its server and channel automatically. Replace the hostname
in these examples with your own and point its DNS A record to your server. Only publish an AAAA
record if IPv6 works.

## Server

Use Python 3.10 or later. These steps assume a fresh Debian 13 host and a root shell.

```sh
apt-get update
apt-get install git python3
git clone https://github.com/pie27182/tet4-server.git /opt/tet4-server
cd /opt/tet4-server
python3 -m tet4server --help
```

If help lacks `--web` or the server serves SVG as `application/octet-stream`, [server PR 54](https://github.com/pie27182/tet4-server/pull/54)
has the browser support. The following commands select the tested revision in that fresh clone.

```sh
git fetch origin refs/pull/54/head
git switch --detach 5000e36711d9cee6985c8fde83e343a0533bbad9
python3 -m tet4server --help
```

## Client

On your own computer, follow [Host it](README.md#host-it) through conversion and `npm run build`.
Only deploy assets you may distribute. Copy the contents of the resulting `dist` directory to a
fresh `/opt/tet4-site` on the server. Keep the original game, database, keys and logs outside
that directory.

```sh
# On your computer in the web client checkout
npm ci
python3 convert.py /path/to/the/game
npm run build
scp -r dist admin@play.example.org:tet4-site
# On the server as root, for a first deployment
cp -r /home/admin/tet4-site /opt/tet4-site
chmod -R a+rX /opt/tet4-site
test -r /opt/tet4-site/game/lobby.pack
```

## Browser players

Allow TCP ports 80 and 443 in the firewall and keep SSH access. The game services listen on
loopback. Caddy handles certificates, redirects and WebSocket upgrades.

```sh
apt-get install caddy
useradd --system --create-home --home-dir /var/lib/tet4 --shell /usr/sbin/nologin tet4
```

Save this as `/etc/systemd/system/tet4.service`.

```ini
[Unit]
Description=Tet4 server and browser client
After=network.target

[Service]
User=tet4
WorkingDirectory=/opt/tet4-server
ExecStart=/usr/bin/python3 -B -m tet4server --db /var/lib/tet4/tet4.db --web /opt/tet4-site
Restart=on-failure
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=/var/lib/tet4
PrivateTmp=yes
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

Replace the demo site in `/etc/caddy/Caddyfile` with this block. Keep existing sites.

```caddyfile
play.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

```sh
systemctl daemon-reload
systemctl enable --now tet4
curl -fI http://127.0.0.1:8080/
caddy validate --config /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy
curl -fI https://play.example.org/
```

## Desktop players too

If you also want the desktop launcher, use the [public server setup](https://github.com/pie27182/tet4-server/blob/5000e36711d9cee6985c8fde83e343a0533bbad9/docs/DEPLOY.md)
in place of the browser-only service and Caddy above. Keep its database, public address,
certificate, renewal hook and launcher ports. Add `--web /opt/tet4-site --web-port 443`
to ExecStart and `AmbientCapabilities=CAP_NET_BIND_SERVICE` under `[Service]`. Allow TCP 443.
Leave port 443 free for this process. Its certificate covers both accounts and the web page.

Desktop players use the launcher with the hostname. They need TCP 10455, 15000 and 15001–15002
for one channel, plus two more ports per extra channel. Web players still use one link.

## Check and update

Try two browser profiles with different accounts. Create a room, join and play. Developer tools
should show WebSockets such as `wss://play.example.org/15001`. The number in the path selects a
service through port 443. For connection failures check `journalctl -u tet4 -n 50`, the proxy's
Host and Origin headers, and whether `/messages.txt` and `/game/lobby.pack` load.

Back up the SQLite database before changing server versions. Rebuild the client in a clean
checkout after converter changes. Replace the site directory between matches, reload the page
and check both players again. Restart the service after server or certificate changes.
