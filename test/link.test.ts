import assert from "node:assert/strict";
import { test } from "node:test";
import { pickKiwiPort } from "../src/link.js";

const v1 = { path: "/dev/tty.usbserial-110", vendorId: "1a86", productId: "7523" };
const v2 = { path: "/dev/tty.usbmodemTEST0001", vendorId: "1A86", productId: "55D3", manufacturer: "Cytrence" };
const other = { path: "/dev/tty.usbmodemOTHER", vendorId: "1a86", productId: "55d3", manufacturer: "wch.cn" };
const unrelated = { path: "/dev/tty.Bluetooth-Incoming-Port" };

test("pickKiwiPort finds both the Kiwi v1.1 and the Kiwi+ v2", () => {
  assert.equal(pickKiwiPort([unrelated, v1]), v1);
  assert.equal(pickKiwiPort([unrelated, v2]), v2);
});

test("pickKiwiPort prefers a port made by Cytrence over the same chip in another gadget", () => {
  assert.equal(pickKiwiPort([other, v2]), v2);
  assert.equal(pickKiwiPort([v1, v2]), v2);
  assert.equal(pickKiwiPort([other, v1]), v1);
});

test("pickKiwiPort ignores everything else", () => {
  assert.equal(pickKiwiPort([]), undefined);
  assert.equal(pickKiwiPort([unrelated, { path: "COM3", vendorId: "2341", productId: "7523" }]), undefined);
});
