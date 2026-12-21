export interface PukokWasmExports {
  pukok_ascii_to_pua: (byte: number) => number;
  pukok_pua_to_ascii: (cp: number) => number;
}

let cachedExports: PukokWasmExports | null = null;

/**
 * Optionally load `public/wasm/pukok_core.wasm` compiled from `rust/src/lib.rs`.
 * Returns null if the WASM binary has not been built yet.
 */
export async function loadPukokWasm(): Promise<PukokWasmExports | null> {
  if (cachedExports) return cachedExports;
  try {
    const resp = await fetch(`${import.meta.env.BASE_URL}wasm/pukok_core.wasm`);
    if (!resp.ok) return null;
    const { instance } = await WebAssembly.instantiateStreaming(resp);
    cachedExports = instance.exports as unknown as PukokWasmExports;
    return cachedExports;
  } catch {
    return null;
  }
}
