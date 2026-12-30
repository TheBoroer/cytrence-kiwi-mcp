import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.js";
import { Kiwi } from "../src/kiwi.js";
import { type KiwiInfo, type KiwiState, MsgType } from "../src/protocol.js";

/** A Kiwi whose link answers from memory. It obeys the network message only when `obeys`. */
function fakeKiwi(features: number, obeys = true) {
  const kiwi = new Kiwi({ ...loadConfig(), serialPort: "/dev/does-not-exist" });
  const sent: Array<[number, string]> = [];
  let networkLink = false;
  kiwi.link.requestInfo = async () => ({ model: "Test", features, firmwareBuilds: [], raw: "" }) satisfies KiwiInfo;
  kiwi.link.requestState = async () => ({ temperatureC: 40, networkLink, pins: [] }) satisfies KiwiState;
  kiwi.link.send = async (type, body) => {
    sent.push([type, Buffer.from(body).toString("hex")]);
    if (obeys) networkLink = body[0] === 1;
  };
  return { kiwi, sent };
}

test("the network link is switched and confirmed", async () => {
  const { kiwi, sent } = fakeKiwi(0x10);
  await kiwi.setNetworkLink(true);
  await kiwi.setNetworkLink(false);
  assert.deepEqual(sent, [
    [MsgType.NetworkLink, "01"],
    [MsgType.NetworkLink, "00"],
  ]);
});

test("a Kiwi without a network link is sent nothing", async () => {
  const { kiwi, sent } = fakeKiwi(0);
  await assert.rejects(kiwi.setNetworkLink(true), /no network link/);
  assert.deepEqual(sent, []);
});

test("a link that doesn't switch is reported", async () => {
  await assert.rejects(fakeKiwi(0x10, false).kiwi.setNetworkLink(true), /did not confirm/);
});

test("the agent may not switch the link until it is allowed to", () => {
  const { kiwi } = fakeKiwi(0x10);
  assert.throws(() => kiwi.settings.require("agentNetwork"), /is off/);
  kiwi.settings.set("agentNetwork", true);
  kiwi.settings.require("agentNetwork");
});
