// Local dev server with live reload. Run: node dev.js   then open the address it prints.
// Save any file in src/ (or index.html) and the page reloads by itself. Code errors
// show in a red box on the page. Run "npm install" once first.
// After scripts/local-https.ps1 has been run, the address is always https://arc-core.localhost
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const folder = path.join(os.homedir(), ".arc-core-3d");
const [cert, key] = ["cert.pem", "key.pem"].map((f) => path.join(folder, f));
const secure = fs.existsSync(cert) && fs.existsSync(key);

(async () => {
  const { createServer } = await import("vite");
  // The fixed address needs the fixed port, so this stops if 443 is taken instead of moving on.
  const server = await createServer(secure ? { server: { https: { cert: fs.readFileSync(cert), key: fs.readFileSync(key) }, port: 443, strictPort: true } } : {});
  await server.listen();
  if (secure) console.log("  https://arc-core.localhost");
  else server.printUrls();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
