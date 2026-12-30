import { defineConfig } from "vite";

// Static client: source lives in src/ (TypeScript), generated/converted assets and
// look templates live in public/ and are copied verbatim to the build root.
export default defineConfig({
    root: ".",
    publicDir: "public",
    build: {
        outDir: "dist",
        emptyOutDir: true,
        target: "es2022",
        cssCodeSplit: true,
        modulePreload: { polyfill: false },
    },
    worker: { format: "es" },
    server: { host: "127.0.0.1", port: 5173 },
    preview: { host: "127.0.0.1", port: 4173 },
});
