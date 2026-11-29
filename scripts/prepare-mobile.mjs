import { copyFile, cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(import.meta.url);
const socketEntry = require.resolve("socket.io-client");
// socketEntry resolves to socket.io-client/build/cjs/index.js; go up to the package root.
const socketRoot = path.resolve(path.dirname(socketEntry), "../..");
const socketClient = path.join(socketRoot, "dist/socket.io.min.js");
const threeEntry = require.resolve("three");
const threeRoot = path.dirname(path.dirname(threeEntry));
await mkdir("public/vendor/three", { recursive: true });
await cp(path.join(threeRoot, "build"), "public/vendor/three/build", { recursive: true });
await cp(path.join(threeRoot, "examples/jsm"), "public/vendor/three/examples/jsm", { recursive: true });
await copyFile(socketClient, path.resolve("public/socket.io-client.min.js"));
console.log("Three.js, loaders and Socket.IO client copied to local game assets.");
