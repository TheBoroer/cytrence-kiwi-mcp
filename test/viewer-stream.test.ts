import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { type Snapshot, VideoCapture, jpegSplitter } from "../src/video.js";

/** The smallest header jpegSize() accepts: SOI, a SOF0 segment, EOI. */
const jpeg = (size: number) => Buffer.from(`ffd8ffc0000b0800${size.toString(16)}00${size.toString(16)}01011100ffd9`, "hex");

test("jpegSplitter reassembles frames however the stream is cut", () => {
  const stream = Buffer.concat([jpeg(16), jpeg(32), jpeg(48)]);
  for (let step = 1; step <= stream.length; step++) {
    const got: Buffer[] = [];
    const push = jpegSplitter((j) => got.push(j));
    for (let i = 0; i < stream.length; i += step) push(stream.subarray(i, i + step));
    assert.deepEqual(got, [jpeg(16), jpeg(32), jpeg(48)], `chunks of ${step}`);
  }
});

test("the viewer gets its own larger frames and the agent keeps its size", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "kiwi-test-"));
  const ffmpeg = join(dir, "ffmpeg");
  writeFileSync(join(dir, "small"), jpeg(16));
  writeFileSync(join(dir, "large"), jpeg(32));
  writeFileSync(
    ffmpeg,
    `#!/bin/sh
echo "$*" >> "${dir}/runs"
case "$*" in *pipe:3*) wide=1;; esac
while cat "${dir}/small"; do [ -n "$wide" ] && cat "${dir}/large" >&3; sleep 0.05; done
`,
  );
  chmodSync(ffmpeg, 0o755);
  const runs = () => readFileSync(join(dir, "runs"), "utf8").trim().split("\n");
  const video = new VideoCapture({ ffmpegPath: ffmpeg, device: "test", detectBars: () => false, log: () => undefined });
  try {
    assert.equal((await video.snapshot()).width, 16);
    assert.equal(runs().length, 1);
    assert.doesNotMatch(runs()[0]!, /pipe:3/);

    // A screenshot asked for while the stream is being swapped still gets its frame.
    let unsubscribe: () => void = () => undefined;
    const frame = new Promise<Snapshot>((resolve, reject) => {
      video.subscribe(resolve).then((u) => (unsubscribe = u), reject);
    });
    const during = video.snapshot();
    assert.equal((await frame).width, 32);
    assert.equal((await during).width, 16);
    assert.equal(runs().length, 2);
    assert.match(runs()[1]!, /fps=30,scale=1920:-2 .*pipe:3/);

    // Another viewer shares the running ffmpeg.
    (await video.subscribe(() => undefined))();
    assert.equal(runs().length, 2);
    // Changing the rate swaps the stream under the viewer; setting the same one doesn't.
    await video.setViewerFps(60);
    await video.setViewerFps(60);
    await video.snapshot();
    assert.equal(runs().length, 3);
    assert.match(runs()[2]!, /-framerate 60 .*fps=60,scale=1920:-2 .*pipe:3/);
    unsubscribe();
  } finally {
    video.stop();
    rmSync(dir, { recursive: true });
  }
});
