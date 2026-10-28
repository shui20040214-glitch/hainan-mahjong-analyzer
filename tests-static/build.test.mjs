import assert from "node:assert/strict";
import { readFile, readdir, access } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const output = new URL("../dist-static/", import.meta.url);
const root = new URL("../", import.meta.url);
const context = () => ({ seatWind: "east", roundWind: "east", flowers: [], melds: [], visible: Array(34).fill(0) });
const counts = tiles => {
  const hand = Array(34).fill(0);
  for (const tile of tiles) hand[tile]++;
  return hand;
};

test("static deployment does not trigger the Next.js server adapter", async () => {
  // EdgeOne also scans the repository, independently of the Vite UI preset.
  // An empty next.config.ts is enough to activate its OpenNext build hook.
  const files = await readdir(root);
  assert.deepEqual(files.filter(name => /^next\.config\.[cm]?[jt]s$/.test(name)), []);
  const manifest = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  const dependencies = { ...manifest.dependencies, ...manifest.devDependencies };
  assert.equal(dependencies.next, undefined);
  assert.equal(dependencies["@edgeone/opennextjs-pages"], undefined);
  const deployment = JSON.parse(await readFile(new URL("edgeone.json", root), "utf8"));
  assert.equal(deployment.buildCommand, "pnpm build:static");
  assert.equal(deployment.outputDirectory, "dist-static");
  assert.match(manifest.scripts["build:static"], /--config vite\.static\.config\.ts$/);
});

async function builtWorker() {
  const names = await readdir(new URL("assets/", output));
  const name = names.find(name => /^efficiency\.worker-.*\.js$/.test(name));
  assert.ok(name, "The static package must include the calculation Worker");
  const source = await readFile(new URL(`assets/${name}`, output), "utf8");
  let reply;
  const self = { postMessage: value => { reply = value; } };
  vm.runInNewContext(source, { self }, { timeout: 5000 });
  return tiles => {
    self.onmessage({ data: { action: "position", hand: counts(tiles), context: context() } });
    assert.equal(reply.error, undefined);
    return reply.result;
  };
}

test("static entry references packaged assets and includes all 34 tile faces", async () => {
  const html = await readFile(new URL("index.html", output), "utf8");
  assert.match(html, /width=device-width/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /type="module"/);
  assert.match(html, /rel="stylesheet"/);
  assert.doesNotMatch(html, /main\.tsx|\/@vite|signin-with-chatgpt/);
  for (const [, path] of html.matchAll(/(?:src|href|content)="(\/[^\"]+)"/g)) {
    await access(new URL(path.slice(1), output));
  }
  const tileNames = await readdir(new URL("tiles/", output));
  assert.equal(tileNames.filter(name => name.endsWith(".svg")).length, 34);
  await access(new URL("tiles/LICENSE.md", output));
});

test("packaged Worker preserves the screenshot recommendation and probability", async () => {
  const analyze = await builtWorker();
  const result = analyze([1, 1, 2, 10, 11, 11, 12, 17]);
  assert.equal(result.mode, "discard");
  assert.equal(result.options[0].discard, 17);
  assert.equal(result.options[0].outs, 33);
  assert.equal(result.options[0].probability.unseen, 128);
  assert.equal(result.options[0].probability.percent.toFixed(1), "25.8");
});

test("packaged Worker recognizes complete hands before discard suggestions", async () => {
  const analyze = await builtWorker();
  const result = analyze([0, 1, 2, 9, 10, 11, 22, 22]);
  assert.equal(result.mode, "win");
  assert.ok(result.win);
  assert.equal(result.options, undefined);
  const waiting = analyze([0, 1, 2, 12, 13, 24, 24]);
  assert.equal(waiting.mode, "waiting");
  assert.equal(waiting.efficiency.shanten.minimum, 0);
  assert.equal(Array.from(waiting.efficiency.waits, wait => wait.tile).join(","), "11,14");
});
