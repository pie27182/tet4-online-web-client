// Connections to the server: WebSockets that stand for the ports of the desktop client.

import { pack, unpack } from "./codec.js";

const NO_CIPHER = new Uint8Array(48);       // in place of a share of the key: nothing is encrypted

function open(port) {
    const socket = new WebSocket(`${location.protocol.replace("http", "ws")}//${location.host}/${port}`);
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
    constructor(port, on, closed) {
        this.on = on;
        this.waiting = new Map();
        this.ready = this.hear("ready");
        this.socket = open(port);
        this.socket.onopen = () => {
            this.socket.send(NO_CIPHER);
            this.heard("ready");
        };
        this.socket.onmessage = ({ data }) => {
            for (const message of unpack(new Uint8Array(data).subarray(4))) this.heard(...message);
        };
        this.socket.onclose = () => {
            for (const { reject } of this.waiting.values()) reject(new Error("connection closed"));
            closed();
        };
    }

    heard(name, fields) {
        this.waiting.get(name)?.resolve(fields);
        this.waiting.delete(name);
        this.on[name]?.(fields);
    }

    /** The next message of this name; it fails if the connection ends before. */
    hear(name) {
        return new Promise((resolve, reject) => this.waiting.set(name, { resolve, reject }));
    }

    send(name, values) {
        this.socket.send(pack(name, values));
    }

    /** Sends a message and waits for another. */
    async ask(name, values, answer) {
        await this.ready;
        this.send(name, values);
        return this.hear(answer);
    }

    close() {
        this.socket.onclose = null;
        this.socket.close();
    }
}
