import { build } from "esbuild";
import sharp from "sharp";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, readdir, mkdir, copyFile, rm, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.join(root, "miniprogram");
const output = path.join(root, "dist-miniprogram");
const artifacts = path.join(root, "outputs");
const tileNames = [
  ...["Man", "Pin", "Sou"].flatMap(suit => Array.from({ length: 9 }, (_, index) => `${suit}${index + 1}`)),
  "Ton", "Nan", "Shaa", "Pei", "Chun", "Hatsu", "Haku",
];
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

async function filesUnder(directory) {
  const result = [];
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, "en"))) {
    const filename = path.join(directory, entry.name);
    // Never follow a user-created link outside the narrowly scoped build tree.
    if (entry.isSymbolicLink()) throw new Error(`Symbolic links are not allowed in Mini Program sources: ${filename}`);
    if (entry.isDirectory()) result.push(...await filesUnder(filename));
    else result.push(filename);
  }
  return result;
}

async function copySources() {
  for (const filename of await filesUnder(source)) {
    const relative = path.relative(source, filename);
    if (!/\.(js|json|wxml|wxss|png)$/.test(relative) || path.basename(relative) === "project.private.config.json") continue;
    const target = path.join(output, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(filename, target);
  }
}

async function buildCore() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: ["miniprogram/core-entry.ts"],
    bundle: true,
    platform: "neutral",
    format: "cjs",
    target: "es2017",
    minify: true,
    legalComments: "none",
    write: false,
    metafile: true,
    banner: { js: "/* Generated from lib/*.ts by build:miniprogram. Do not edit this bundle. */" },
  });
  if (Object.values(result.metafile.outputs).some(file => file.imports.length)) throw new Error("Mini Program core must be a self-contained local bundle.");
  const core = result.outputFiles[0].contents;
  for (const location of ["utils/core.js", "workers/core.js"]) {
    const target = path.join(output, location);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, core);
  }
  return Object.keys(result.metafile.inputs).sort();
}

async function buildTileFaces() {
  const target = path.join(output, "assets", "tiles");
  await mkdir(target, { recursive: true });
  // Original SVG artwork is 3:4. PNG avoids differences in local SVG support.
  // 144×192 is ample for compact phone tiles and keeps the package small.
  for (const name of tileNames) {
    await sharp(path.join(root, "public", "tiles", `${name}.svg`), { density: 96 })
      .resize(144, 192, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9, palette: true, colours: 128, dither: 0 })
      .toFile(path.join(target, `${name}.png`));
  }
  await copyFile(path.join(root, "public", "tiles", "LICENSE.md"), path.join(target, "LICENSE.md"));
}

async function main() {
  // Destructive cleanup is restricted to this exact generated child directory.
  if (path.dirname(path.resolve(output)) !== path.resolve(root) || path.basename(output) !== "dist-miniprogram") {
    throw new Error("Unsafe output path; refusing cleanup.");
  }
  const existing = await lstat(output).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  if (existing?.isSymbolicLink()) throw new Error("Output must not be a symbolic link.");
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  await copySources();
  const coreSources = await buildCore();
  await buildTileFaces();
  for (const required of ["pages/index/index.js", "pages/index/index.wxml", "pages/index/index.wxss", "utils/calculation.js", "workers/calculation.js"]) {
    await readFile(path.join(output, required));
  }

  const files = [];
  const zipped = {};
  let totalBytes = 0;
  for (const filename of await filesUnder(output)) {
    const name = path.relative(output, filename).split(path.sep).join("/");
    const bytes = await readFile(filename);
    totalBytes += bytes.byteLength;
    files.push({ path: name, bytes: bytes.byteLength, sha256: sha256(bytes) });
    // Stable timestamps make an identical checkout produce an identical ZIP.
    zipped[name] = [bytes, { mtime: new Date("2020-01-01T00:00:00Z") }];
  }
  if (totalBytes > 2 * 1024 * 1024) throw new Error(`Package exceeds conservative 2 MiB budget: ${totalBytes} bytes.`);
  let sourceCommit = "unknown";
  try { sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* A source ZIP need not contain .git. */ }
  const manifest = JSON.stringify({
    format: 1, appid: "wxc6aa76296141139f", sourceCommit,
    note: "Source hashes below describe the actual build; HEAD may include uncommitted changes. No device QA implied.",
    coreSources: await Promise.all(coreSources.map(async filename => ({ path: filename.split(path.sep).join("/"), sha256: sha256(await readFile(path.join(root, filename))) }))),
    packageBytes: totalBytes, files,
  }, null, 2) + "\n";
  await writeFile(path.join(output, "BUILD-MANIFEST.json"), manifest);
  zipped["BUILD-MANIFEST.json"] = [Buffer.from(manifest), { mtime: new Date("2020-01-01T00:00:00Z") }];
  await mkdir(artifacts, { recursive: true });
  const zipPath = path.join(artifacts, "qiongma-wechat-miniprogram.zip");
  await writeFile(zipPath, zipSync(zipped, { level: 9 }));
  console.log(`Mini Program built: ${output}`);
  console.log(`${files.length} files, ${(totalBytes / 1024).toFixed(1)} KiB uncompressed (manifest excluded).`);
  console.log(`Import folder above in WeChat DevTools. Archive: ${zipPath}`);
}

await main();
