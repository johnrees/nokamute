/* @ts-self-types="./nokamute.d.ts" */
// The nokamute Hive engine: a WebAssembly module behind one synchronous function, `uhp`.
// This file stays free of imports so that it can be served as it is.

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });

let compiled; // the WebAssembly.Module, kept to replace an instance that failed
let wasm; // the exports of the live instance
let seeded; // whether that instance has opened its session
let loading; // the init() in flight
let input; // what the module has yet to read
let output; // what it has written

/** The module's memory from `at`, which growing moves. */
const bytes = (at, length) => new Uint8Array(wasm.memory.buffer, at, length);
const view = () => new DataView(wasm.memory.buffer);

// The module is built for WASI, but all it does is read, write and tell the time. Ultra's runtime
// takes "not supported" for an answer to the rest.
const wasi = {
  fd_read(_fd, iovs, _count, size) {
    const iov = view();
    const chunk = input.subarray(0, iov.getUint32(iovs + 4, true));
    bytes(iov.getUint32(iovs, true)).set(chunk);
    input = input.subarray(chunk.length);
    iov.setUint32(size, chunk.length, true);
    return 0;
  },
  fd_write(fd, iovs, _count, size) {
    const iov = view();
    const chunk = bytes(iov.getUint32(iovs, true), iov.getUint32(iovs + 4, true));
    if (fd === 1) output += decoder.decode(chunk);
    iov.setUint32(size, chunk.length, true);
    return 0;
  },
  clock_time_get(_id, _precision, time) {
    view().setBigUint64(time, BigInt(Math.round(performance.now() * 1e6)), true);
    return 0;
  },
  proc_exit(status) {
    throw new Error(`exit status ${status}`);
  },
};
const unsupported = () => 52; // ENOSYS
const imports = {
  wasi_snapshot_preview1: new Proxy(wasi, { get: (known, name) => known[name] ?? unsupported }),
};

function adopt(instance) {
  wasm = instance.exports;
  seeded = false;
}

/** The live instance's exports, after replacing an instance that failed. */
function live() {
  if (!wasm) adopt(new WebAssembly.Instance(compiled, imports));
  return wasm;
}

/** Unwraps `{ [name]: input }`; a bare input passes through. */
function argument(input, name) {
  const wrapped = input && Object.getPrototypeOf(input) === Object.prototype;
  return wrapped ? input[name] : input;
}

async function compile(input) {
  let source = (await input) ?? new URL("nokamute_bg.wasm", import.meta.url);
  if (typeof source === "string" || source instanceof URL || source instanceof Request) {
    source = await fetch(source);
  }
  if (source instanceof WebAssembly.Module) return source;
  if (!(source instanceof Response)) return WebAssembly.compile(source);

  if (!source.ok) {
    const { status, statusText, url } = source;
    throw new Error(`failed to fetch Wasm: ${status} ${statusText} fetching '${url}'`);
  }
  if (WebAssembly.compileStreaming) {
    try {
      return await WebAssembly.compileStreaming(source);
    } catch (error) {
      // Streaming refuses any other MIME type before it reads the body.
      if (source.bodyUsed || source.headers.get("Content-Type") === "application/wasm") throw error;
      console.warn("Serve .wasm files as application/wasm to load them faster.", error);
    }
  }
  return WebAssembly.compile(await source.arrayBuffer());
}

async function load(input) {
  const module = await compile(input);
  const instance = await WebAssembly.instantiate(module, imports);
  if (compiled) return; // initSync() got there first
  adopt(instance);
  compiled = module;
}

export default async function init(module_or_path) {
  if (!compiled) {
    loading ??= load(argument(module_or_path, "module_or_path")).finally(() => {
      loading = undefined;
    });
    await loading;
  }
  return live();
}

export function initSync(module) {
  if (!compiled) {
    let source = argument(module, "module");
    if (!(source instanceof WebAssembly.Module)) source = new WebAssembly.Module(source);
    adopt(new WebAssembly.Instance(source, imports));
    compiled = source;
  }
  return live();
}

/** One run of the module: it reads `line` and this returns what it writes. */
function run(engine, line) {
  input = line;
  output = "";
  engine._start();
  return output;
}

/** Runs one UHP command and returns the reply, without the closing `ok`. */
export function uhp(command) {
  if (!compiled) throw new Error("nokamute: call init() or initSync() before uhp()");
  const line = encoder.encode(command);
  const engine = live();
  try {
    if (!seeded) {
      // The first run takes the seed. Asked for here because Cloudflare Workers forbid random
      // values in global scope.
      run(engine, crypto.getRandomValues(new Uint8Array(8)));
      seeded = true;
    }
    return run(engine, line).replace(/\n?ok\n$/, "");
  } catch (error) {
    // A trap leaves the session half-updated, so the next call starts over.
    wasm = undefined;
    throw new Error(`nokamute engine failed: ${error.message}`, { cause: error });
  }
}
