// Connections to the server: WebSockets that stand for the ports of the desktop client.

import { pack, unpack } from "./codec.js";

const FIRST_CHANNEL = 15001;                // each channel has two ports, and one for browsers
const bridge = !!document.querySelector('meta[name="tet4-bridge"]');

function open(port) {
    const secure = location.protocol === "https:";
    const web = Number(location.port || (secure ? 443 : 80));
    const channel = Math.max(0, port - FIRST_CHANNEL >> 1);
    const address = bridge ? `${location.host}/ws` : `${location.hostname}:${web + channel}`;
    const socket = new WebSocket(`${secure ? "wss" : "ws"}://${address}/${port}`);
    socket.binaryType = "arraybuffer";
    return socket;
}

/** The first answer of a service: the accounts (JSON) or the directory. */
export function ask(port, request) {
    return new Promise((resolve, reject) => {
        const socket = open(port);
        socket.onopen = () => socket.send(request);
        socket.onmessage = ({ data }) => {
            resolve(new Uint8Array(data));
            socket.close();
        };
        socket.onclose = () => reject(new Error("no answer"));
    });
}

/** A channel socket or a game socket. `on` has a function for each message that matters. */
export class Connection {
    constructor(port, on = {}, closed = () => {}) {
        this.on = on;
        this.waiting = new Map();
        this.socket = open(port);
        this.ready = new Promise((resolve, reject) => {
            this.socket.onopen = () => {
                if (!bridge) this.socket.send(new Uint8Array(48));  // native --web handshake
                resolve();
            };
            this.socket.onclose = () => {
                const error = new Error("connection closed");
                reject(error);
                for (const waiting of this.waiting.values()) waiting.reject(error);
                this.waiting.clear();
                closed();
            };
        });
        this.socket.onmessage = ({ data }) => {
            for (const [name, fields] of unpack(new Uint8Array(data).subarray(4))) {
                this.waiting.get(name)?.resolve(fields);
                this.waiting.delete(name);
                this.on[name]?.(fields);
            }
        };
    }

    send(name, values) {
        this.socket.send(pack(name, values));
    }

    /** The next message of this name. */
    hear(name) {
        return new Promise((resolve, reject) => this.waiting.set(name, { resolve, reject }));
    }

    /** Sends a message and waits for another. */
    ask(name, values, answer) {
        this.send(name, values);
        return this.hear(answer);
    }

    close() {
        this.socket.onclose = null;
        this.socket.close();
    }
}
