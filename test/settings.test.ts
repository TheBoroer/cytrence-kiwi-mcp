import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { loadConfig } from "../src/config.js";
import { Kiwi } from "../src/kiwi.js";
import { serve } from "../src/serve.js";
import { Settings } from "../src/settings.js";

const dir = mkdtempSync(join(tmpdir(), "kiwi-test-"));
after(() => rmSync(dir, { recursive: true }));

test("a switch is saved and wins over the environment", () => {
  const file = join(dir, "new", "settings.json");
  const config = { ...loadConfig(), invertScroll: true };
  const settings = new Settings(config, file);
  assert.equal(settings.get("invertScroll"), true);
  assert.doesNotThrow(() => settings.require("invertScroll"));
  settings.set("invertScroll", false);
  assert.equal(new Settings(config, file).get("invertScroll"), false);
  assert.throws(() => settings.require("invertScroll"), /is off/);
  // Untouched switches keep following the environment.
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { invertScroll: false });
});

test("a damaged settings file is ignored", () => {
  const file = join(dir, "bad.json");
  for (const text of ["{", "null", '{"invertScroll":"yes","nope":true}']) {
    writeFileSync(file, text);
    assert.equal(new Settings(loadConfig(), file).get("invertScroll"), false);
  }
});

test("only the viewer page can flip a switch", async () => {
  const kiwi = new Kiwi({ ...loadConfig(), serialPort: "/dev/does-not-exist", ffmpegPath: "/nonexistent/ffmpeg" });
  const running = await serve(kiwi, { port: 0 });
  const post = (body: unknown, headers: Record<string, string>) =>
    fetch(`${running.url}/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  try {
    const flip = { key: "invertScroll", value: true };
    assert.equal((await post(flip, {})).status, 403);
    assert.equal((await post(flip, { Origin: "http://localhost:3000" })).status, 403);
    assert.equal(kiwi.settings.get("invertScroll"), false);
    assert.equal((await post({ key: "toString", value: true }, { Origin: running.url })).status, 400);
    assert.equal((await post(flip, { Origin: running.url })).status, 200);
    assert.equal(kiwi.settings.get("invertScroll"), true);
  } finally {
    await running.close();
  }
});
