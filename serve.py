#!/usr/bin/env python3
"""Web client for a stock tet4-server running on this computer.

Run beside the server, with both checkouts in the same directory or tet4server on PYTHONPATH.
For public access put a TLS reverse proxy in front and pass --domain.
"""
import argparse
import asyncio
import secrets
import ssl
import sys
from pathlib import Path

from aiohttp import WSMsgType, web

SITE = Path(__file__).resolve().parent / "site"
sys.path.append(str(SITE.parents[1] / "tet4-server"))

from tet4server import settings
from tet4server.client import codec
from tet4server.client.cipher import SHARE, encrypt_all, streams
from tet4server.client.players import ports

LOCAL = "127.0.0.1"
MESSAGES = Path(codec.__file__).with_name("messages.txt")
TIMEOUT = 10


async def exchange(reader, writer):
    """Use the same client-side handshake as tet4-server's tests/support.py."""
    share = secrets.token_bytes(SHARE)
    writer.write(share)
    reply = await asyncio.wait_for(reader.readexactly(SHARE), TIMEOUT)
    return streams(share, reply)


async def bridge(ws, port, reader, writer):
    """JSON lines for accounts and length-prefixed frames for everything else."""
    accounts = port == settings.ACCOUNTS_PORT
    sent = received = None
    if not accounts and port != settings.DIRECTORY_PORT:
        sent, received = await exchange(reader, writer)

    async def upstream():
        async for message in ws:
            if message.type != WSMsgType.BINARY:
                return
            data = message.data
            if accounts:
                if not data.endswith(b"\n") or b"\n" in data[:-1]:
                    return
            elif len(data) < 8 or codec.U32.unpack_from(data)[0] != len(data) - 4:
                return
            writer.write(encrypt_all([sent], data)[0] if sent else data)
            await writer.drain()

    async def downstream():
        while True:
            if accounts:
                data = await reader.readline()
                if not data:
                    return
            else:
                header = await reader.readexactly(4)
                if received:
                    header = received.decrypt(header)
                size, = codec.U32.unpack(header)
                if not 4 <= size <= settings.MAX_BACKLOG:
                    return
                body = await reader.readexactly(size)
                data = header + (received.decrypt(body) if received else body)
            await ws.send_bytes(data)

    tasks = [asyncio.create_task(direction()) for direction in (upstream, downstream)]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


async def connect(request):
    domain = request.app["domain"]
    if domain:
        if request.host != domain:
            raise web.HTTPForbidden()
        origin = f"https://{domain}"
    else:
        if request.url.host not in (LOCAL, "localhost"):
            raise web.HTTPForbidden()
        origin = f"http://{request.host}"
    if request.headers.get("Origin") != origin:
        raise web.HTTPForbidden()
    port = int(request.match_info["port"])
    ws = web.WebSocketResponse(max_msg_size=settings.MAX_FRAME + 4)
    if not ws.can_prepare(request).ok:
        raise web.HTTPBadRequest()
    try:
        tls = request.app["tls"] if port == settings.ACCOUNTS_PORT else None
        connection = asyncio.open_connection(LOCAL, port, ssl=tls, server_hostname=domain if tls else None)
        reader, writer = await asyncio.wait_for(connection, TIMEOUT)
    except (OSError, asyncio.TimeoutError):
        raise web.HTTPBadGateway(text="Is tet4-server running?")
    try:
        await ws.prepare(request)
        await bridge(ws, port, reader, writer)
    except (OSError, EOFError, asyncio.TimeoutError):
        pass
    finally:
        writer.close()
        await ws.close()
    return ws


async def index(request):
    html = (SITE / "index.html").read_text("utf-8")
    return web.Response(content_type="text/html", text=html.replace(
        "<title>", '<meta name="tet4-bridge">\n<title>', 1))


async def messages(request):
    return web.FileResponse(MESSAGES)


def application(channels, domain=None, accounts_tls=False):
    app = web.Application()
    app["domain"] = domain
    app["tls"] = ssl.create_default_context() if accounts_tls else None
    app.router.add_get("/", index)
    app.router.add_get("/index.html", index)
    app.router.add_get("/messages.txt", messages)
    allowed = [settings.ACCOUNTS_PORT, settings.DIRECTORY_PORT]
    for number in range(1, channels + 1):
        allowed.extend(ports(number))
    choices = "|".join(map(str, allowed))
    app.router.add_get("/ws/{port:" + choices + "}", connect)
    app.router.add_static("/", SITE)
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=3000)
    parser.add_argument("--channels", type=int, default=1, help="as on tet4-server")
    parser.add_argument("--domain", help="public HTTPS hostname behind a reverse proxy")
    parser.add_argument("--accounts-tls", action="store_true",
                        help="verify the account service's TLS certificate for --domain")
    args = parser.parse_args()
    if args.accounts_tls and not args.domain:
        parser.error("--accounts-tls needs --domain")
    if not 1 <= args.channels <= settings.MAX_CHANNELS:
        parser.error(f"--channels: 1 to {settings.MAX_CHANNELS}")
    app = application(args.channels, args.domain, args.accounts_tls)
    web.run_app(app, host=LOCAL, port=args.port, access_log=None)
