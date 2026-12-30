import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.js";
import { Kiwi } from "../src/kiwi.js";
import { type Snapshot, frameDifference } from "../src/video.js";

test("frameDifference ignores noise and counts clear changes", () => {
  const a = new Uint8Array(1000).fill(100);
  assert.equal(frameDifference(a, a.map((v, i) => v + (i % 2 ? 8 : -8))), 0);
  assert.equal(frameDifference(a, a.map((v, i) => (i < 10 ? 200 : v))), 0.01);
  assert.equal(frameDifference(a, new Uint8Array(5)), 1);
});

/** A Kiwi whose screen shows `luma(msSinceStart)` all over. */
function fakeKiwi(luma: (ms: number) => number): Kiwi {
  const kiwi = new Kiwi(loadConfig());
  const started = Date.now();
  kiwi.video.snapshot = async (): Promise<Snapshot> => {
    const now = Date.now();
    return { jpeg: Buffer.from([luma(now - started)]), width: 1280, height: 720, capturedAt: now };
  };
  kiwi.video.thumbnail = async (snap) => Buffer.alloc(100, snap.jpeg[0]);
  return kiwi;
}

test("waiting for a change returns when the screen changes, or at the timeout", async () => {
  const changed = await fakeKiwi((ms) => (ms < 400 ? 0 : 200)).waitFor("change", 5_000);
  assert.equal(changed.met, true);
  assert.ok(changed.waitedMs >= 350 && changed.waitedMs < 2_000, `${changed.waitedMs}`);
  const same = await fakeKiwi(() => 0).waitFor("change", 600);
  assert.equal(same.met, false);
  assert.ok(same.waitedMs >= 600);
});

test("a change since the last screenshot counts even if it came before the wait", async () => {
  const kiwi = fakeKiwi((ms) => (ms < 100 ? 0 : 200));
  await kiwi.screenshot();
  await new Promise((r) => setTimeout(r, 200));
  const result = await kiwi.waitFor("change", 5_000);
  assert.equal(result.met, true);
  assert.ok(result.waitedMs < 200, `${result.waitedMs}`);
});

test("waiting for still outlasts the movement, slow fades included", async () => {
  const result = await fakeKiwi((ms) => Math.min(200, ms / 5)).waitFor("still", 8_000);
  assert.equal(result.met, true);
  assert.ok(result.waitedMs >= 2_300, `${result.waitedMs}`);
  assert.equal((await fakeKiwi((ms) => (ms / 2) % 250).waitFor("still", 2_000)).met, false);
});
