import assert from "node:assert/strict";
import { readFile, access, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import { unzipSync } from "fflate";
import { executeAnalysis } from "../lib/analysis-request.ts";

const output = new URL("../dist-miniprogram/", import.meta.url);
const read = path => readFile(new URL(path, output), "utf8");
const context = () => ({ seatWind: "east", roundWind: "east", flowers: [], melds: [], visible: Array(34).fill(0) });
const counts = tiles => {
  const hand = Array(34).fill(0);
  for (const tile of tiles) hand[tile]++;
  return hand;
};
async function loadCore() {
  const cjsModule = { exports: {} };
  vm.runInNewContext(await read("utils/core.js"), { module: cjsModule, exports: cjsModule.exports }, { timeout: 5000 });
  return cjsModule.exports;
}

test("native import configuration uses the supplied public AppID and local worker", async () => {
  const project = JSON.parse(await read("project.config.json"));
  const app = JSON.parse(await read("app.json"));
  assert.equal(project.appid, "wxc6aa76296141139f");
  assert.equal(project.compileType, "miniprogram");
  assert.equal(project.miniprogramRoot, "./");
  assert.deepEqual(app.pages, ["pages/index/index"]);
  assert.equal(app.workers, "workers");
  assert.equal(app.window.navigationBarTitleText, "琼麻牌效助手");
  for (const ext of ["js", "wxml", "wxss"]) await access(new URL(`pages/index/index.${ext}`, output));
  await access(new URL(`${app.workers}/calculation.js`, output));
  await access(new URL(app.sitemapLocation, output));
  assert.equal(await read("utils/core.js"), await read("workers/core.js"));
  assert.doesNotMatch(await read("utils/core.js"), /require\(|window\.|document\.|fetch\(|https?:\/\//);
});

test("all 34 local tile faces are PNG at 144×192 and retain source licensing", async () => {
  const names = await readdir(new URL("assets/tiles/", output));
  assert.equal(names.filter(name => name.endsWith(".png")).length, 34);
  for (const name of names.filter(name => name.endsWith(".png"))) {
    const bytes = await readFile(new URL(`assets/tiles/${name}`, output));
    assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    assert.equal(bytes.readUInt32BE(16), 144);
    assert.equal(bytes.readUInt32BE(20), 192);
  }
  assert.match(await read("assets/tiles/LICENSE.md"), /CC0|public domain/i);
});

test("packaged core preserves example recommendation, outs and probability", async () => {
  const core = await loadCore();
  const result = core.executeAnalysis({ action: "position", hand: counts([1, 1, 2, 10, 11, 11, 12, 17]), context: context() });
  assert.equal(result.mode, "discard");
  assert.equal(result.options[0].discard, 17);
  assert.equal(result.options[0].outs, 33);
  assert.equal(result.options[0].probability.unseen, 128);
  assert.equal(result.options[0].probability.percent.toFixed(1), "25.8");
  assert.equal(core.TILE_NAMES.length, 34);
  assert.equal(core.FLOWER_NAMES.length, 8);
  for (const fn of ["knownCounts", "meldLabel", "windName", "shantenLabel", "formatProbability", "probabilityLabel"]) assert.equal(typeof core[fn], "function");
});

test("packaged core shows win first and detects waits with omitted melds", async () => {
  const core = await loadCore();
  const win = core.executeAnalysis({ action: "position", hand: counts([0, 1, 2, 9, 10, 11, 22, 22]), context: context() });
  assert.equal(win.mode, "win");
  assert.equal(win.options, undefined);
  const waiting = core.executeAnalysis({ action: "position", hand: counts([0, 1, 2, 12, 13, 24, 24]), context: context() });
  assert.equal(waiting.mode, "waiting");
  assert.equal(waiting.efficiency.shanten.minimum, 0);
  assert.equal(waiting.unknownMelds, 2);
  assert.equal(Array.from(waiting.efficiency.waits, value => value.tile).join(","), "11,14");
});

test("compiled native core agrees with original TS across hand sizes and special shapes", async () => {
  const core = await loadCore();
  const examples = [
    [33], [33, 33], [0, 1, 2, 3], [8, 8, 8, 12, 12],
    [0, 3, 6, 9, 12, 15, 18], [0, 2, 5, 9, 12, 15, 19, 28],
    [0, 1, 2, 9, 10, 11, 18, 19, 22, 22],
    [0, 1, 2, 9, 10, 11, 18, 19, 20, 27, 27],
    [0, 1, 4, 7, 9, 12, 16, 18, 22, 25, 27, 29, 31],
    [0, 0, 3, 3, 6, 6, 10, 10, 13, 13, 18, 18, 30, 30],
    [0, 0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33],
  ];
  for (const tiles of examples) {
    const request = { action: "position", hand: counts(tiles), context: context() };
    assert.deepEqual(JSON.parse(JSON.stringify(core.executeAnalysis(request))), JSON.parse(JSON.stringify(executeAnalysis(request))));
  }
});

test("build manifest and ZIP cover identical files within a conservative 2 MiB budget", async () => {
  const manifest = JSON.parse(await read("BUILD-MANIFEST.json"));
  const zipped = unzipSync(await readFile(new URL("../outputs/qiongma-wechat-miniprogram.zip", import.meta.url)));
  assert.ok(manifest.packageBytes < 2 * 1024 * 1024);
  let sum = 0;
  for (const file of manifest.files) {
    const bytes = await readFile(new URL(file.path, output));
    assert.equal(bytes.byteLength, file.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
    assert.deepEqual(Buffer.from(zipped[file.path]), bytes);
    sum += bytes.byteLength;
  }
  assert.equal(sum, manifest.packageBytes);
  assert.equal(Object.keys(zipped).length, manifest.files.length + 1);
  assert.equal(Buffer.from(zipped["BUILD-MANIFEST.json"]).toString(), await read("BUILD-MANIFEST.json"));
});
