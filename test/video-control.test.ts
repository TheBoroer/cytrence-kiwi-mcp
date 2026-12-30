import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.js";
import { Kiwi } from "../src/kiwi.js";
import type { KiwiInfo } from "../src/protocol.js";
import { Settings } from "../src/settings.js";
import { VideoControl } from "../src/video-control.js";

function fakeChip(reply: string, signal = reply) {
  const sent: string[] = [];
  let open = 0;
  let asked = 0;
  const control = new VideoControl(async () => {
    open++;
    return {
      sendFeatureReport: (data) => {
        asked = data[1]!;
        return sent.push(Buffer.from(data).toString("hex"));
      },
      getFeatureReport: () => Buffer.from(asked === 0x0b ? signal : reply, "hex"),
      close: () => void open--,
    };
  }, 20);
  return { control, sent, stillOpen: () => open };
}

const OK = "000a00000000000000";

test("signal reads a real reply, and no picture as undefined", async () => {
  const chip = fakeChip("000b00070a07800438"); // Real reply from a Kiwi+ v2.
  assert.deepEqual(await chip.control.signal(), { width: 1920, height: 1080 });
  assert.deepEqual(chip.sent, ["000b01000000000000"]);
  assert.equal(await fakeChip("000b00000000000000").control.signal(), undefined);
});

test("settings are 9-byte reports, and a refusal is an error that still closes the device", async () => {
  const chip = fakeChip(OK, "000b00070b050002d0"); // 1280x720
  await chip.control.setResolution("1280x720");
  await chip.control.setSharpness(true);
  await chip.control.setPicture({ brightness: 50, contrast: 60, saturation: 70, hue: 80 });
  assert.deepEqual(chip.sent, ["000a040b0000000000", "000b01000000000000", "000a07010000000000", "000a08323c46500000"]);
  await assert.rejects(chip.control.setPicture({ brightness: 101, contrast: 50, saturation: 50, hue: 50 }), /0 to 100/);
  const refusing = fakeChip("000a01000000000000");
  await assert.rejects(refusing.control.setSharpness(true), /refused/);
  assert.equal(refusing.stillOpen(), 0);
});

test("changing one picture setting keeps the others, and a Standard Kiwi is sent nothing", async () => {
  const config = { ...loadConfig(), serialPort: "/dev/does-not-exist" };
  const chip = fakeChip(OK);
  const kiwi = new Kiwi(config, new Settings(config), chip.control);
  let sku = 2;
  kiwi.link.requestInfo = async () => ({ model: "Test", sku, firmwareBuilds: [], raw: "" }) satisfies KiwiInfo;
  await kiwi.changeVideo({ brightness: 60 });
  await kiwi.changeVideo({ hue: 40 });
  assert.deepEqual(chip.sent, ["000a083c3232320000", "000a083c3232280000"]);
  sku = 1;
  await assert.rejects(kiwi.changeVideo({ hue: 50 }), /no picture controls/);
  await assert.rejects(kiwi.changeVideo({}), /No video setting/);
  assert.equal(chip.sent.length, 2);
});

test("a target that doesn't follow a resolution change is reported", async () => {
  await assert.rejects(fakeChip(OK, "000b00070a07800438").control.setResolution("1280x720"), /is sending 1920x1080/);
  await assert.rejects(fakeChip(OK, "000b00000000000000").control.setResolution("1280x720"), /no picture/);
});
