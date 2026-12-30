import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.js";
import { Kiwi, plainText } from "../src/kiwi.js";
import { type KiwiInfo, MsgType, encodeFrame } from "../src/protocol.js";
import { serve } from "../src/serve.js";

/** A Kiwi whose UART echoes everything back in upper case. */
function echoKiwi(sidePins = 3) {
  const kiwi = new Kiwi({ ...loadConfig(), serialPort: "/dev/does-not-exist" });
  const sizes: number[] = [];
  kiwi.link.requestInfo = async () => ({ model: "Test", sidePins, firmwareBuilds: [], raw: "" }) satisfies KiwiInfo;
  kiwi.link.open = async () => undefined as never;
  kiwi.link.send = async (type, body) => {
    assert.equal(type, MsgType.Uart);
    sizes.push(body.length);
    const echo = Buffer.from(Buffer.from(body).toString().toUpperCase());
    (kiwi.link as unknown as { onData(chunk: Buffer): void }).onData(encodeFrame(MsgType.Uart, echo, 1));
  };
  return { kiwi, sizes };
}

test("the serial console sends in chunks and returns what came back once", async () => {
  const { kiwi, sizes } = echoKiwi();
  assert.equal(await kiwi.exchangeUart("a".repeat(300), 0), "A".repeat(300));
  assert.deepEqual(sizes, [256, 44]);
  assert.equal(await kiwi.exchangeUart(undefined, 0), "");
});

test("a Kiwi without side pins has no serial console", async () => {
  const { kiwi, sizes } = echoKiwi(0);
  await assert.rejects(kiwi.sendUart("x"), /no side pins/);
  assert.deepEqual(sizes, []);
});

test("plainText drops colors and cursor moves but keeps the text", () => {
  assert.equal(plainText("\x1b[1;32mroot@pi\x1b[0m:~# ls\r\n\x1b]0;title\x07a\tb\x1b[K"), "root@pi:~# ls\na\tb");
});

test("the viewer streams console output, and hanging up stops listening", async () => {
  const { kiwi } = echoKiwi();
  const running = await serve(kiwi, { port: 0 });
  const abort = new AbortController();
  try {
    const stream = await fetch(`${running.url}/device/uart`, { signal: abort.signal });
    assert.equal(stream.status, 200);
    const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
    await reader.read(); // ": open"
    const sent = await fetch(`${running.url}/device/uart`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "hi" }),
    });
    assert.equal(sent.status, 200);
    assert.match((await reader.read()).value ?? "", /event: uart\ndata: "HI"/);
    abort.abort();
    const listeners = (kiwi.link as unknown as { uartListeners: Set<unknown> }).uartListeners;
    for (let i = 0; i < 50 && listeners.size; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(listeners.size, 0);
  } finally {
    await running.close();
  }
});
