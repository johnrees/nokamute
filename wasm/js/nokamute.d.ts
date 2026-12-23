/* tslint:disable */
/* eslint-disable */

/**
 * Runs one Universal Hive Protocol command and returns the reply, without the closing `ok`.
 * A command longer than 64 KiB of UTF-8 gets an `err` reply.
 * Throws if the engine fails; the next call starts a new session with no game.
 */
export function uhp(command: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

/** The exports of the WebAssembly instance. */
export interface InitOutput {
    readonly memory: WebAssembly.Memory;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates `module` at once, from bytes or a compiled `WebAssembly.Module`.
 * Later calls return the same instance.
 *
 * @param {{ module: SyncInitInput } | SyncInitInput} module
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * Loads and instantiates the module. With no argument, fetches `nokamute_bg.wasm` from beside this
 * script. Later calls return the same instance.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>} [module_or_path]
 */
export default function init(module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
