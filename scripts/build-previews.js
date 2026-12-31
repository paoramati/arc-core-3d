// Builds every open pull request's branch into dist/preview/<branch>/, next to the live game.
// Run by .github/workflows/deploy.yml after the live game is built.
//   PULLS  JSON list of { number, headRefName, isCrossRepository }
//   REPO   address to clone from
// Writes the ones that worked to previews.json. A branch that does not build is skipped.
const { execFileSync, execSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.join(__dirname, "..");
const built = [];
for (const { number, headRefName: branch, isCrossRepository } of JSON.parse(process.env.PULLS)) {
  // Forks are strangers' code. It must not be published on our site.
  if (isCrossRepository) continue;
  const slug = branch.replace(/[^A-Za-z0-9_-]+/g, "-");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "preview-"));
  try {
    console.log(`Building ${branch} (#${number})`);
    execFileSync("git", ["clone", "--quiet", "--depth=1", `--branch=${branch}`, process.env.REPO, dir], { stdio: "inherit" });
    for (const command of ["npm ci --no-audit --no-fund", "npm run build"]) execSync(command, { cwd: dir, stdio: "inherit", timeout: 300000 });
    if (!fs.existsSync(path.join(dir, "dist", "index.html"))) throw new Error("no dist/index.html");
    fs.cpSync(path.join(dir, "dist"), path.join(root, "dist", "preview", slug), { recursive: true });
    built.push({ number, slug });
  } catch (e) {
    console.log(`::warning::No preview for ${branch} (#${number}): ${e.message.split("\n")[0]}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}
fs.writeFileSync(path.join(root, "previews.json"), JSON.stringify(built));
console.log(`${built.length} previews built`);
