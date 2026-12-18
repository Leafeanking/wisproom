import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const LICENSE_FILE_RE = /^(license|licence|copying|notice|thirdpartynotices)/i;

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function getPackageNameFromNodeModulesPath(relPath) {
  const normalized = relPath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("node_modules/");
  if (idx === -1) return normalized;
  return normalized.slice(idx + "node_modules/".length);
}

function readPackageLicenseFiles(pkgDir) {
  if (!fs.existsSync(pkgDir)) return [];
  const entries = fs
    .readdirSync(pkgDir, { withFileTypes: true })
    .filter((e) => e.isFile() && LICENSE_FILE_RE.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  return entries.map((e) => ({
    filename: e.name,
    content: fs.readFileSync(path.join(pkgDir, e.name), "utf8").trim(),
  }));
}

function formatAuthor(author) {
  if (!author) return "the respective authors";
  if (typeof author === "string") return author;
  if (typeof author === "object" && typeof author.name === "string") {
    return author.email ? `${author.name} <${author.email}>` : author.name;
  }
  return "the respective authors";
}

function fallbackLicenseNotice(pkgJson, spdxLicense) {
  const author = formatAuthor(pkgJson.author);
  const repo =
    typeof pkgJson.repository === "string"
      ? pkgJson.repository
      : pkgJson.repository?.url ?? "";
  const lines = [
    `SPDX License: ${spdxLicense}`,
    `Authors / Copyright: ${author}`,
  ];
  if (repo) {
    lines.push(`Repository: ${repo}`);
  }
  lines.push(
    "No standalone LICENSE file was packaged in the upstream npm tarball; " +
      `distributed under the ${spdxLicense} license terms declared in package.json.`
  );
  return lines.join("\n");
}

function buildNotices() {
  const lock = readJson(path.join(ROOT, "package-lock.json"));
  const pyodidePkg = readJson(
    path.join(ROOT, "node_modules/pyodide/package.json")
  );
  const pyodideLock = readJson(
    path.join(ROOT, "node_modules/pyodide/pyodide-lock.json")
  );

  const pyodideVersion = pyodideLock.info?.version ?? pyodidePkg.version;
  const pythonVersion = pyodideLock.info?.python ?? "3.12";

  const seen = new Map();
  for (const [relPath, entry] of Object.entries(lock.packages ?? {})) {
    if (relPath === "" || entry.dev) continue;
    const name = entry.name ?? getPackageNameFromNodeModulesPath(relPath);
    const version = entry.version ?? "unknown";
    const key = `${name}@${version}`;
    if (seen.has(key)) continue;

    const pkgDir = path.join(ROOT, relPath);
    const pkgJsonPath = path.join(pkgDir, "package.json");
    const pkgJson = fs.existsSync(pkgJsonPath) ? readJson(pkgJsonPath) : {};
    seen.set(key, {
      name,
      version,
      license: entry.license ?? pkgJson.license ?? "UNKNOWN",
      pkgDir,
      pkgJson,
      files: readPackageLicenseFiles(pkgDir),
    });
  }

  const packages = Array.from(seen.values()).sort((a, b) =>
    `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`)
  );

  const mplFilePath = path.join(ROOT, "node_modules/lightningcss/LICENSE");
  const mplText = fs.existsSync(mplFilePath)
    ? fs.readFileSync(mplFilePath, "utf8").trim()
    : "Mozilla Public License Version 2.0 (full text: https://www.mozilla.org/en-US/MPL/2.0/)";

  const out = [];
  out.push("WISPROOM THIRD-PARTY OPEN-SOURCE SOFTWARE NOTICES");
  out.push("================================================");
  out.push("");
  out.push(
    "WispRoom itself is proprietary software (All Rights Reserved). The WispRoom"
  );
  out.push(
    "web application and edge worker incorporate open-source software components"
  );
  out.push(
    "whose copyright notices, licenses, and source-availability disclosures are"
  );
  out.push("reproduced below.");
  out.push("");
  out.push("SECTION 1: SPECIAL RUNTIME & WEBASSEMBLY BINARY NOTICES");
  out.push("-------------------------------------------------------");
  out.push("");
  out.push(`1. Pyodide (${pyodideVersion}) — Mozilla Public License 2.0 (MPL-2.0)`);
  out.push(
    "WispRoom serves unmodified Pyodide Executable Form files under /assets/pyodide/"
  );
  out.push(
    "(pyodide.mjs, pyodide.asm.js, pyodide.asm.wasm, python_stdlib.zip, pyodide-lock.json)."
  );
  out.push(
    `Pursuant to MPL-2.0 Section 3.2(a), the Complete Corresponding Source Code Form`
  );
  out.push(
    `for Pyodide v${pyodideVersion} is publicly available without charge at:`
  );
  out.push(`  Release tag:    https://github.com/pyodide/pyodide/releases/tag/${pyodideVersion}`);
  out.push(
    `  Source archive: https://github.com/pyodide/pyodide/archive/refs/tags/${pyodideVersion}.tar.gz`
  );
  out.push(
    "Optional third-party Python packages imported by user scripts at runtime are"
  );
  out.push(
    "fetched directly by the user's browser from https://cdn.jsdelivr.net/pyodide/"
  );
  out.push("under their respective upstream open-source licenses.");
  out.push("");
  out.push(mplText);
  out.push("");
  out.push(
    `2. CPython (${pythonVersion}) & Standard Library — Python Software Foundation License v2 (PSF-2.0)`
  );
  out.push(
    "Pyodide bundles the CPython runtime and standard library (python_stdlib.zip)."
  );
  out.push(
    "Copyright (c) 2001-2026 Python Software Foundation. All Rights Reserved."
  );
  out.push(
    "Licensed under the Python Software Foundation License Version 2 (PSF-2.0):"
  );
  out.push("  https://docs.python.org/3/license.html");
  out.push(
    "Emscripten runtime components used by WebAssembly builds are licensed under"
  );
  out.push("MIT / University of Illinois/NCSA Open Source License.");
  out.push("");
  out.push(
    "3. PGlite (@electric-sql/pglite) & PostgreSQL WebAssembly Engine (Apache-2.0 + PostgreSQL License)"
  );
  out.push(
    "PGlite is licensed under Apache-2.0 (reproduced below) and compiles PostgreSQL to WebAssembly."
  );
  out.push(
    "PostgreSQL Database Management System (formerly called Postgres, then Postgres95):"
  );
  out.push(
    "  Portions Copyright (c) 1996-2026, The PostgreSQL Global Development Group"
  );
  out.push(
    "  Portions Copyright (c) 1994, The Regents of the University of California"
  );
  out.push(
    "  PostgreSQL License: https://www.postgresql.org/about/licence/"
  );
  out.push("");
  out.push("SECTION 2: PRODUCTION DEPENDENCY INDEX");
  out.push("--------------------------------------");
  out.push(`Total unique production packages: ${packages.length}`);
  out.push("");
  for (const pkg of packages) {
    out.push(`- ${pkg.name}@${pkg.version} (${pkg.license})`);
  }
  out.push("");
  out.push("SECTION 3: FULL PACKAGE LICENSE & ATTRIBUTION TEXTS");
  out.push("---------------------------------------------------");

  for (const pkg of packages) {
    out.push("");
    out.push("================================================================================");
    out.push(`${pkg.name}@${pkg.version} — License: ${pkg.license}`);
    out.push("================================================================================");
    if (pkg.files.length > 0) {
      for (const file of pkg.files) {
        out.push(`--- ${file.filename} ---`);
        out.push(file.content);
        out.push("");
      }
    } else {
      out.push(fallbackLicenseNotice(pkg.pkgJson, pkg.license));
      out.push("");
    }
  }

  return `${out.join("\n").trimEnd()}\n`;
}

const outputPath = path.join(ROOT, "public/THIRD-PARTY-NOTICES.txt");
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, buildNotices(), "utf8");
console.log(`Wrote ${path.relative(ROOT, outputPath)}`);
