// Browser bundles resolve `@umf/core` to the WASM build. That build fetches
// this file next to the module URL (`new URL('umf_core_wasm_bg.wasm', import.meta.url)`).
export const umfBrowserWasmPath='node_modules/@umf/core/dist/umf_core_wasm_bg.wasm';

export function umfBrowserWasmResponse(pathname:string):Response|undefined{
 if(pathname!=='/umf_core_wasm_bg.wasm')return;
 return new Response(Bun.file(umfBrowserWasmPath),{headers:{'content-type':'application/wasm'}});
}
