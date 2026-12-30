import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig } from "../src/config.js";
import { Kiwi, missingVideoHint } from "../src/kiwi.js";

test("missingVideoHint blames the USB link only when the control port is there", () => {
  assert.match(missingVideoHint(true), /USB 2 speed/);
  assert.match(missingVideoHint(true), /flipping/);
  assert.match(missingVideoHint(true), /HDMI/);
  assert.doesNotMatch(missingVideoHint(false), /USB 2 speed/);
});

test("a screenshot without a capture device says what to check", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "kiwi-test-"));
  try {
    // Stands in for an ffmpeg that lists no devices.
    const ffmpeg = join(dir, "ffmpeg");
    writeFileSync(ffmpeg, "#!/bin/sh\nexit 1\n");
    chmodSync(ffmpeg, 0o755);
    const shot = (serialPort: string) => new Kiwi({ ...loadConfig(), ffmpegPath: ffmpeg, serialPort }).screenshot();
    if (process.platform === "darwin") {
      await assert.rejects(shot(ffmpeg), /No Kiwi capture device found\..*USB 2 speed/);
      await assert.rejects(shot(join(dir, "missing")), /control port wasn't found either/);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
