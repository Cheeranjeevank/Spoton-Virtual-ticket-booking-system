import fs from "node:fs";
import path from "node:path";
import cp from "node:child_process";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const backendDir = path.join(repoRoot, "Backend");
const frontendDir = path.join(repoRoot, "frontend");

const tmpFiles = [];
function cleanupTemp() {
  for (const f of tmpFiles) {
    try { fs.unlinkSync(f); } catch { /* ignore */ }
  }
}

function checkNodeSyntax(filePath, asModule = false) {
  if (asModule && !filePath.startsWith(backendDir)) {
    const tmp = path.join(os.tmpdir(), `spoton_ci_${tmpFiles.length + 1}.mjs`);
    fs.copyFileSync(filePath, tmp);
    tmpFiles.push(tmp);
    cp.execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
    return;
  }
  cp.execFileSync(process.execPath, ["--check", filePath], { stdio: "pipe" });
}

try {
  const backendFiles = [
    path.join(backendDir, "server.js"),
    path.join(backendDir, "config/db.js"),
    path.join(backendDir, "seed.js"),
    path.join(backendDir, "seedScreens.js"),
    path.join(backendDir, "seedall.js"),
    path.join(backendDir, "test.js")
  ];
  for (const f of backendFiles) {
    if (fs.existsSync(f)) {
      checkNodeSyntax(f, true);
      console.log(`OK: ${path.relative(repoRoot, f)}`);
    }
  }

  const frontendJsChecks = [
    { rel: "js/script.js", isModule: false },
    { rel: "js/toast.js", isModule: false },
    { rel: "js/theatre3d.js", isModule: true },
    { rel: "js/core/auth.js", isModule: true },
    { rel: "js/core/config.js", isModule: true },
    { rel: "js/core/socket.js", isModule: true },
    { rel: "js/core/seatSelection.js", isModule: true }
  ];
  for (const { rel, isModule } of frontendJsChecks) {
    const full = path.join(frontendDir, rel);
    if (fs.existsSync(full)) {
      checkNodeSyntax(full, isModule);
      console.log(`OK: frontend/${rel}`);
    }
  }

  const htmlEntries = fs.readdirSync(frontendDir)
    .filter(name => name.endsWith(".html"))
    .sort();

  for (const name of htmlEntries) {
    const full = path.join(frontendDir, name);
    const html = fs.readFileSync(full, "utf8");
    const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi;
    let m;
    let count = 0;
    while ((m = re.exec(html)) !== null) {
      count++;
      if (/\btype=["']importmap["']/i.test(m[1])) {
        JSON.parse(m[2]);
        continue;
      }
      const isModule = /\btype=["']module["']/i.test(m[1]);
      const ext = isModule ? "mjs" : "js";
      const tmp = path.join(os.tmpdir(), `spoton_html_${tmpFiles.length + 1}.${ext}`);
      fs.writeFileSync(tmp, m[2]);
      tmpFiles.push(tmp);
      cp.execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
    }
    console.log(`OK: frontend/${name} (${count} inline script(s))`);
  }

  console.log("✅ ALL_SYNTAX_AND_IMPORTMAP_CHECKS_PASSED");
} finally {
  cleanupTemp();
}
