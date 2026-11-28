// Hosts the Rust/WASM engine off the main thread so AI searches never freeze the UI.
// Protocol: the worker posts { type: 'ready' } (or 'init-error') once, then answers each
// { id, method, args } request with { id, ok, result | error }.
import init, { WasmForkmate } from '../wasm/forkmate_wasm.js';

interface EngineRequest {
  id: number;
  method: string;
  args: unknown[];
}

const scope = self as unknown as {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<EngineRequest>) => void) | null;
};

let engine: WasmForkmate | null = null;

function describe(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

init().then(
  () => {
    engine = new WasmForkmate('Standard');
    scope.postMessage({ type: 'ready' });
  },
  (err) => scope.postMessage({ type: 'init-error', error: describe(err) }),
);

scope.onmessage = (event) => {
  const { id, method, args } = event.data;
  try {
    if (!engine) throw new Error('Engine is not initialised yet.');
    const fn = (engine as unknown as Record<string, unknown>)[method];
    if (typeof fn !== 'function') throw new Error(`Unknown engine method: ${method}`);
    const result = (fn as (...a: unknown[]) => string).apply(engine, args);
    scope.postMessage({ id, ok: true, result });
  } catch (err) {
    scope.postMessage({ id, ok: false, error: describe(err) });
  }
};
