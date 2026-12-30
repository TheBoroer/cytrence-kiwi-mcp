import assert from "node:assert/strict";
import { test } from "node:test";
import { parseChord } from "../src/keys.js";
import { REMOTE_BUTTONS, REMOTE_BUTTON_NAMES } from "../src/remote.js";
import { VIEWER_HTML } from "../src/viewer.js";

test("every remote button is a combo that presses exactly one key", () => {
  for (const name of REMOTE_BUTTON_NAMES) assert.equal(parseChord(REMOTE_BUTTONS[name]).keys.length, 1, name);
  assert.deepEqual(parseChord(REMOTE_BUTTONS.back), { modifiers: 0, keys: [0xf1] });
  assert.deepEqual(parseChord(REMOTE_BUTTONS.home), parseChord("cmd+enter"));
});

test("the viewer's remote has every button once and knows their combos", () => {
  const shown = [...VIEWER_HTML.matchAll(/data-remote="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual([...shown].sort(), [...REMOTE_BUTTON_NAMES].sort());
  assert.ok(VIEWER_HTML.includes(`var REMOTE = ${JSON.stringify(REMOTE_BUTTONS)};`));
});
