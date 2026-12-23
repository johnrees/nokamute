// Tests of the built package: run wasm/build.sh, then `bun test ./wasm/test` or `node --test wasm/test/*.test.mjs`.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import init, { initSync, uhp } from "../pkg/nokamute.js";

const bytes = await readFile(new URL("../pkg/nokamute_bg.wasm", import.meta.url));
const { memory } = await init({ module_or_path: bytes });
const openings = ["wA1", "wB1", "wG1", "wS1"];

/** A separate copy of the glue, with nothing loaded. */
let copies = 0;
const fresh = () => import(`../pkg/nokamute.js?copy=${++copies}`);

const gameOver = (state) => /;(Draw|WhiteWins|BlackWins);/.test(state);

/** Plays up to `count` turns picked by a fixed pseudo-random sequence. */
function playRandomly(count, seed) {
  let state = uhp("newgame Base+MLP");
  let played = 0;
  for (; played < count && !gameOver(state); played++) {
    const moves = uhp("validmoves").split(";");
    seed = (seed * 48271) % 2147483647;
    state = uhp(`play ${moves[seed % moves.length]}`);
    assert.doesNotMatch(state, /^(err|invalidmove)/);
  }
  return { state, played };
}

test("answers the protocol", () => {
  assert.match(uhp("info"), /^id nokamute .*\nMosquito;Ladybug;Pillbug$/);
  uhp("newgame Base");
  assert.deepEqual(uhp("validmoves").split(";").sort(), openings);
  uhp("play wA1");
  uhp("play bB1 -wA1");
  assert.equal(uhp("play wQ wA1-"), "Base;InProgress;Black[2];wA1;bB1 -wA1;wQ wA1-");

  for (const limit of ["depth 1", "time 00:00:01", "depthorseconds 1 3600", "depthorseconds 99 0.05"]) {
    uhp("newgame Base");
    assert.ok(openings.includes(uhp(`bestmove ${limit}`)), limit);
  }

  assert.doesNotMatch(uhp("options"), /NumThreads/);
  assert.equal(uhp("options get TableSizeMiB"), "TableSizeMiB;int;8;100;1;256");
  assert.equal(uhp("options set TableSizeMiB 2"), "TableSizeMiB;int;2;100;1;256");
  for (const bad of ["fdjskl", "get fakeoption", "set TableSizeMiB 0", "set TableSizeMiB 500"]) {
    assert.match(uhp(`options ${bad}`), /^err/, bad);
  }
});

test("bestmove keeps to its time limit", () => {
  playRandomly(20, 7);
  const start = performance.now();
  assert.doesNotMatch(uhp("bestmove seconds 0.5"), /^err/);
  const seconds = (performance.now() - start) / 1000;
  assert.ok(seconds < 0.7, `took ${seconds} s`);
});

test("replays hundreds of random turns and their game strings", () => {
  let total = 0;
  for (let seed = 1; total < 400; seed++) {
    const { state, played } = playRandomly(200, seed);
    assert.equal(uhp(`newgame ${state}`), state);
    total += played;
  }
});

test("takes Unicode, and commands of up to 64 KiB", () => {
  assert.equal(uhp("play ünïcödé🐝"), "invalidmove ünïcödé🐝");
  const longest = `play ${"é".repeat(32765)}x`; // 65536 bytes
  assert.match(uhp(longest), /^invalidmove é/);
  assert.equal(uhp(`${longest}x`), "err command longer than 65536 bytes");
  assert.equal(uhp("x".repeat(10_000_000)), "err command longer than 65536 bytes");
  assert.match(uhp("info"), /^id nokamute/);
});

// A minute, as Bun would give up after five seconds.
test("uses no more memory for 100,000 more commands", { timeout: 60_000 }, () => {
  const { state } = playRandomly(60, 3);
  const commands = [
    "info",
    `newgame ${state}`,
    "validmoves",
    "bestmove depth 1",
    "pv",
    `play ${uhp("bestmove depth 1")}`,
    "undo",
    "options",
    "newgame Base",
    "play wS1",
    "pass",
    "play nonsense",
    "bestmove depth 0",
    "newgame Nonsense",
    "nonsense",
    "x".repeat(70_000),
  ];
  const run = (calls) => {
    for (let call = 0; call < calls; call++) uhp(commands[call % commands.length]);
  };
  // Deeper searches, the first of them with the engine started afresh.
  const deepen = () => {
    uhp("options set TableSizeMiB 8");
    uhp(`newgame ${state}`);
    for (let search = 0; search < 20; search++) uhp("bestmove depth 3");
  };
  run(10 * commands.length);
  deepen();
  const size = memory.buffer.byteLength;
  run(100_000);
  deepen();
  assert.equal(memory.buffer.byteLength, size);
});

test("starts a new session after the engine traps", async () => {
  const glue = await fresh();
  const { memory } = glue.initSync({ module: bytes });
  glue.uhp("newgame Base");
  // Every pointer in the module now leads nowhere.
  new Uint8Array(memory.buffer).fill(0xff);
  assert.throws(() => glue.uhp("validmoves"), /nokamute engine failed: /);
  assert.match(glue.uhp("validmoves"), /^err/);
  assert.equal(glue.uhp("newgame Base"), "Base;NotStarted;White[1]");
});

test("loads from each kind of input, once", async (t) => {
  const wasm = () => new Response(bytes, { headers: { "Content-Type": "application/wasm" } });
  const requested = [];
  t.mock.method(globalThis, "fetch", async (input) => {
    requested.push(String(input));
    return wasm();
  });
  t.mock.method(console, "warn", () => {});
  const inputs = [
    undefined,
    "http://host.invalid/engine.wasm",
    new Uint8Array(bytes).buffer,
    { module_or_path: Promise.resolve(wasm()) },
    { module_or_path: new Response(bytes, { headers: { "Content-Type": "text/plain" } }) },
    await WebAssembly.compile(bytes),
  ];
  for (const input of inputs) {
    const glue = await fresh();
    assert.throws(() => glue.uhp("info"), /call init/);
    const [first, second] = await Promise.all([glue.default(input), glue.default(input)]);
    assert.equal(first, second);
    assert.equal(glue.initSync({ module: bytes }), first);
    assert.match(glue.uhp("info"), /^id nokamute/);
  }
  assert.equal(requested.length, 2);
  assert.match(requested[0], /\/pkg\/nokamute_bg\.wasm$/);

  const glue = await fresh();
  await assert.rejects(glue.default(new Response("", { status: 404 })), /404/);
  await glue.default(bytes);
  assert.equal(initSync({ module: bytes }).memory, memory);
});
