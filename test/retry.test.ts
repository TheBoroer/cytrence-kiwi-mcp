import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { VideoCapture } from "../src/video.js";

const skip = process.platform === "win32";
let dir: string;
let ffmpeg: string;
const runs = () => (existsSync(join(dir, "runs")) ? readFileSync(join(dir, "runs"), "utf8").trim().split("\n").length : 0);

before(() => {
  dir = mkdtempSync(join(tmpdir(), "kiwi-test-"));
  ffmpeg = join(dir, "ffmpeg");
  // The smallest header jpegSize() accepts: SOI, a SOF0 segment saying 16x16, EOI.
  writeFileSync(join(dir, "frame.jpg"), Buffer.from("ffd8ffc0000b080010001001011100ffd9", "hex"));
  // Opens fine but never sends a frame for the first $HANGS runs, like the Kiwi just after plugging in.
  writeFileSync(
    ffmpeg,
    `#!/bin/sh
echo run >> "${dir}/runs"
if [ "$(wc -l < "${dir}/runs")" -le "$HANGS" ]; then exec sleep 30; fi
sleep "$DELAY"
while cat "${dir}/frame.jpg"; do [ "$ONCE" = 1 ] && exit 0; sleep 0.05; done
`,
  );
  chmodSync(ffmpeg, 0o755);
});
after(() => rmSync(dir, { recursive: true }));

const capture = (idleStopMs: number, hangs: number, delay = 0) => {
  process.env.DELAY = String(delay);
  rmSync(join(dir, "runs"), { force: true });
  process.env.HANGS = String(hangs);
  process.env.ONCE = idleStopMs === 0 ? "1" : "0";
  return new VideoCapture({ ffmpegPath: ffmpeg, device: "test", idleStopMs, detectBars: false, log: () => undefined });
};

test("a stream that never delivers its first frame is restarted once", { skip }, async () => {
  const video = capture(60_000, 1);
  try {
    const [a, b] = await Promise.all([video.snapshot(2_000), video.snapshot(2_000)]);
    assert.equal(a.width, 16);
    assert.equal(b.width, 16);
    assert.equal(runs(), 2);
  } finally {
    video.stop();
  }
});

test("a device that always needs most of the timeout to start still works", { skip }, async () => {
  const video = capture(60_000, 0, 1.2);
  try {
    assert.equal((await video.snapshot(2_000)).width, 16);
    assert.equal(runs(), 2);
  } finally {
    video.stop();
  }
});

test("a one-shot capture that hangs is tried again", { skip }, async () => {
  assert.equal((await capture(0, 1).snapshot(2_000)).height, 16);
  assert.equal(runs(), 2);
});

test("a capture that keeps failing says why, after two tries", { skip }, async () => {
  await assert.rejects(capture(0, 9).snapshot(600), /no video frame within 600 ms/);
  assert.equal(runs(), 2);
  const video = capture(60_000, 9);
  await assert.rejects(video.snapshot(600), /No video frame within 600 ms/);
  assert.equal(runs(), 2);
  video.stop();
});

test("a missing ffmpeg fails right away", async () => {
  const video = new VideoCapture({ ffmpegPath: "/nonexistent/ffmpeg", device: "test", log: () => undefined });
  const started = Date.now();
  await assert.rejects(video.snapshot(5_000), /ENOENT/);
  assert.ok(Date.now() - started < 1_000);
});
