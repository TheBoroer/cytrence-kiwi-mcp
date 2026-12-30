import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHardwarePorts } from "../src/kiwi.js";

test("parseHardwarePorts pairs each adapter with its address", () => {
  const macs = parseHardwarePorts(
    "\nHardware Port: Thunderbolt Bridge\nDevice: bridge0\nEthernet Address: N/A\n\nHardware Port: USB LAN\nDevice: en5\nEthernet Address: 02:00:00:00:00:01\n\nVLAN Configurations\n",
  );
  assert.deepEqual([...macs], [["en5", "02:00:00:00:00:01"]]);
});
