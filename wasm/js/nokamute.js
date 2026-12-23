/* @ts-self-types="./nokamute.d.ts" */
// The nokamute Hive engine: a WebAssembly module behind one synchronous function, `uhp`.
// This file stays free of imports so that it can be served as it is.

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
const imports = { env: { nokamute_now_ms: () => performance.now() } };

let compiled; // the WebAssembly.Module, kept to replace an instance that failed
let wasm; // the exports of the live instance
let session; // the engine's handle within that instance, a BigInt
let loading; // the init() in flight

function adopt(instance) {
  wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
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

/** Lends `use` a buffer of `length` bytes in the module's memory. */
function withBuffer(engine, length, use) {
  // At least one byte: the engine refuses a null pointer, and that is what zero bytes may get.
  const size = length || 1;
  const pointer = engine.blood_alloc(size, 1) >>> 0;
  if (!pointer) throw new Error(`no memory for ${length} bytes`);
  const result = use(pointer);
  engine.blood_free(pointer, size);
  return result;
}

/** Turns whatever escaped the module into an Error that names Blood's record of the trap. */
function failure(engine, error) {
  const at = engine.__blood_last_trap_ptr() >>> 0;
  const [kind, expression, name, length] = new Uint32Array(engine.memory.buffer, at, 4);
  let reason = error.message;
  if (kind || expression || name) {
    // Without a length, `name` is a function's number rather than the address of its name.
    const where = length
      ? decoder.decode(new Uint8Array(engine.memory.buffer, name, length))
      : `function #${name}`;
    reason += ` (Blood trap kind ${kind}, expression ${expression}, in ${where})`;
  }
  return new Error(`nokamute engine failed: ${reason}`, { cause: error });
}

/** Runs one UHP command and returns the reply, without the closing `ok`. */
export function uhp(command) {
  if (!compiled) throw new Error("nokamute: call init() or initSync() before uhp()");
  const line = encoder.encode(command);
  const engine = live();
  try {
    // Asked for here because Cloudflare Workers forbid random values in global scope.
    session ??= engine.nokamute_open(crypto.getRandomValues(new BigUint64Array(1))[0]);
    const length = withBuffer(engine, line.length, (input) => {
      new Uint8Array(engine.memory.buffer).set(line, input);
      return engine.nokamute_command(session, input, line.length) >>> 0;
    });
    return withBuffer(engine, length, (output) => {
      engine.nokamute_read(session, output, length);
      return decoder.decode(new Uint8Array(engine.memory.buffer, output, length));
    });
  } catch (error) {
    // A trap leaves the stack and the session half-updated, so the next call starts over.
    wasm = session = undefined;
    throw failure(engine, error);
  }
}
