import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.js";
import { Kiwi } from "../src/kiwi.js";
import { type KiwiInfo, type KiwiState, MsgType } from "../src/protocol.js";

function fakeKiwi(sidePins: number, pins: KiwiState["pins"] = []) {
  const kiwi = new Kiwi({ ...loadConfig(), serialPort: "/dev/does-not-exist" });
  const sent: string[] = [];
  kiwi.link.requestInfo = async () => ({ model: "Test", features: 0, sidePins, firmwareBuilds: [], raw: "" }) satisfies KiwiInfo;
  kiwi.link.requestState = async () => ({ temperatureC: 40, networkLink: false, pins }) satisfies KiwiState;
  kiwi.link.send = async (type, body) => {
    assert.equal(type, MsgType.SidePin);
    sent.push(Buffer.from(body).toString("hex"));
  };
  return { kiwi, sent };
}

test("a power press sets the pins up, then pulses the right one for half a second", async () => {
  const three = fakeKiwi(3);
  await three.kiwi.pressPowerButton("power");
  assert.deepEqual(three.sent, ["0002000000000000", "0101010000000000", "000301f401000000"]);
  const six = fakeKiwi(6);
  await six.kiwi.pressPowerButton("power");
  await six.kiwi.pressPowerButton("reset");
  assert.deepEqual([six.sent[2], six.sent[5]], ["020301f401000000", "000301f401000000"]);
});

test("a button without a pin sends nothing", async () => {
  for (const [pins, button] of [[0, "power"], [3, "reset"]] as const) {
    const { kiwi, sent } = fakeKiwi(pins);
    await assert.rejects(kiwi.pressPowerButton(button), /no pin/);
    assert.deepEqual(sent, []);
  }
});

test("the status says which buttons exist and whether the LED is lit", async () => {
  const none = await fakeKiwi(0).kiwi.deviceStatus();
  assert.deepEqual([none.powerButtons, none.powerLed], [[], undefined]);
  const lit = await fakeKiwi(3, ["low", "low", undefined, undefined]).kiwi.deviceStatus();
  assert.deepEqual([lit.powerButtons, lit.powerLed], [["power"], true]);
});

test("the agent may not press buttons until it is allowed to", () => {
  assert.throws(() => fakeKiwi(3).kiwi.settings.require("agentPower"), /is off/);
});
