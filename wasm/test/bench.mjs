// Times `bestmove depth 3` and `depth 4` of wasm/pkg against another build of the package,
// alternating between them: `node wasm/test/bench.mjs OTHER_PKG_DIR` (or bun).
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// The same seed for both, so that both search the same tree.
crypto.getRandomValues = (seed) => seed.fill(typeof seed[0] === "bigint" ? 1n : 1);

const load = async (dir) => {
  const glue = await import(new URL("nokamute.js", dir).href);
  glue.initSync({ module: await readFile(new URL("nokamute_bg.wasm", dir)) });
  return glue.uhp;
};
if (!process.argv[2]) throw new Error("usage: node wasm/test/bench.mjs OTHER_PKG_DIR");
const other = await load(pathToFileURL(`${resolve(process.argv[2])}/`));
const built = await load(new URL("../pkg/", import.meta.url));

// Positions after 6, 14 and 24 turns of one fixed game.
const positions = [];
let seed = 12345;
let state = other("newgame Base+MLP");
for (let turn = 1; turn <= 24; turn++) {
  const moves = other("validmoves").split(";").sort();
  seed = (seed * 48271) % 2147483647;
  state = other(`play ${moves[seed % moves.length]}`);
  if ([6, 14, 24].includes(turn)) positions.push(state);
}

function time(uhp, position, depth) {
  uhp("options set TableSizeMiB 8"); // forget what the last search learned
  uhp(`newgame ${position}`);
  const start = performance.now();
  const best = uhp(`bestmove depth ${depth}`);
  if (best.startsWith("err")) throw new Error(best);
  return performance.now() - start;
}

const median = (samples) => samples.sort((a, b) => a - b)[samples.length >> 1];

for (const depth of [3, 4]) {
  const totals = [0, 0];
  for (const position of positions) {
    const samples = [[], []];
    for (let round = 0; round < 7; round++) {
      for (const side of round % 2 ? [1, 0] : [0, 1]) {
        samples[side].push(time([other, built][side], position, depth));
      }
    }
    samples.forEach((each, side) => (totals[side] += median(each)));
  }
  const [theirs, ours] = totals;
  console.log(
    `depth ${depth}: other ${theirs.toFixed(1)} ms, this build ${ours.toFixed(1)} ms ` +
      `(${(ours / theirs).toFixed(2)}x), summed medians over ${positions.length} positions`,
  );
}
