/* tslint:disable */
/* eslint-disable */
export const memory: WebAssembly.Memory;
export const nokamute_open: (seed: bigint) => bigint;
export const nokamute_command: (session: bigint, line: number, length: number) => number;
export const nokamute_read: (session: bigint, out: number, length: number) => number;
export const blood_alloc: (size: number, align: number) => number;
export const blood_free: (pointer: number, size: number) => void;
export const __blood_last_trap_ptr: () => number;
export const __wasm_call_ctors: () => void;
