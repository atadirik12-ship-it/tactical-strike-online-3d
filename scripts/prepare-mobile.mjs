import { access, copyFile, cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const socketEntry = require.resolve("socket.io-client");
// socket.io-client resolves to <package>/build/cjs/index.js.
// Two levels up from its directory is the socket.io-client package root.
const socketRoot = path.resolve(path.dirname(socketEntry), "../..");
const socketClient = path.join(socketRoot, "dist", "socket.io.min.js");

try {
  await access(socketClient);
} catch {
  throw new Error(
    `Socket.IO browser client was not found at: ${socketClient}. ` +
    `Check that socket.io-client is installed (npm install). Resolved entry: ${socketEntry}`
  );
}

const threeEntry = require.resolve("three");
const threeRoot = path.dirname(path.dirname(threeEntry));
await mkdir("public/vendor/three", { recursive: true });
await cp(path.join(threeRoot, "build"), "public/vendor/three/build", { recursive: true, force: true });
await cp(path.join(threeRoot, "examples/jsm"), "public/vendor/three/examples/jsm", { recursive: true, force: true });
await copyFile(socketClient, path.resolve("public/socket.io-client.min.js"));
console.log(`Prepared local assets. Socket.IO client source: ${socketClient}`);
