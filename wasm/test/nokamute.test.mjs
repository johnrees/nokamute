// Tests of the built package: run wasm/build.sh, then `bun test wasm` or `node --test wasm/test/*.test.mjs`.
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

test("takes Unicode and input larger than the module's memory", () => {
  assert.equal(uhp("play ünïcödé🐝"), "invalidmove ünïcödé🐝");
  const before = memory.buffer.byteLength;
  assert.match(uhp("é".repeat(before)), /^err/);
  assert.ok(memory.buffer.byteLength > before);
  assert.match(uhp("info"), /^id nokamute/);
});

test("answers malformed UTF-8 sent straight to the module", async () => {
  const engine = (await fresh()).initSync({ module: bytes });
  const session = engine.nokamute_open(0n);
  const buffer = engine.blood_alloc(64, 1);
  new Uint8Array(engine.memory.buffer).set([0xff], buffer);
  const length = engine.nokamute_command(session, buffer, 1);
  engine.nokamute_read(session, buffer, length);
  const reply = new TextDecoder().decode(new Uint8Array(engine.memory.buffer, buffer, length));
  assert.equal(reply, "err encoding");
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

test("starts a new session after the engine traps", async (t) => {
  const Instance = WebAssembly.Instance;
  let sabotage = false;
  // A handle the module never issued makes it trap for real.
  t.mock.method(WebAssembly, "Instance", function (module, imports) {
    const { exports } = new Instance(module, imports);
    const command = (session, ...rest) => exports.nokamute_command(sabotage ? 1n : session, ...rest);
    return { exports: { ...exports, nokamute_command: command } };
  });
  const glue = await fresh();
  glue.initSync({ module: bytes });
  glue.uhp("newgame Base");
  sabotage = true;
  assert.throws(() => glue.uhp("validmoves"), /nokamute engine failed: .*Blood trap kind \d+/);
  sabotage = false;
  assert.match(glue.uhp("validmoves"), /^err/);
  assert.equal(glue.uhp("newgame Base"), "Base;NotStarted;White[1]");
});
