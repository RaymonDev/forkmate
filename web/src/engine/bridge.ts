import type { AiDifficulty, Coord4D, EngineSnapshot, Move, VariantId } from './types';

/**
 * - `tauri-native`: desktop app, the Rust engine runs natively behind Tauri IPC.
 * - `wasm-worker`: browser, the WASM engine runs in a Web Worker (UI never blocks).
 * - `wasm`: browser fallback, the WASM engine runs on the main thread.
 */
export type EngineBackend = 'tauri-native' | 'wasm-worker' | 'wasm';

export interface ForkmateBridge {
  readonly backend: EngineBackend;
  reset(variant: VariantId): Promise<EngineSnapshot>;
  getSnapshot(): Promise<EngineSnapshot>;
  legalMovesFor(from: Coord4D): Promise<Move[]>;
  makeMove(mv: Move): Promise<EngineSnapshot>;
  undoMove(): Promise<EngineSnapshot>;
  undoTurn(): Promise<EngineSnapshot>;
  submitTurn(): Promise<EngineSnapshot>;
  resign(): Promise<EngineSnapshot>;
  playAiTurn(difficulty: AiDifficulty): Promise<EngineSnapshot>;
  hint(difficulty: AiDifficulty): Promise<Move | null>;
}

/** Rejection used when a long-running request is abandoned (e.g. New Game during an AI search). */
export class CancelledError extends Error {
  constructor() {
    super('Engine request was cancelled.');
    this.name = 'CancelledError';
  }
}

export function isCancelled(err: unknown): boolean {
  return err instanceof CancelledError;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  }
}

class TauriNativeBridge implements ForkmateBridge {
  readonly backend = 'tauri-native' as const;

  private invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
    return window.__TAURI_INTERNALS__!.invoke<T>(cmd, args);
  }

  reset(variant: VariantId) {
    return this.invoke<EngineSnapshot>('engine_reset', { variant });
  }
  getSnapshot() {
    return this.invoke<EngineSnapshot>('engine_snapshot');
  }
  legalMovesFor(from: Coord4D) {
    return this.invoke<Move[]>('engine_legal_moves', { from });
  }
  makeMove(mv: Move) {
    return this.invoke<EngineSnapshot>('engine_make_move', {
      mv: { from: mv.from, to: mv.to, promotion: mv.promotion ?? null },
    });
  }
  undoMove() {
    return this.invoke<EngineSnapshot>('engine_undo_move');
  }
  undoTurn() {
    return this.invoke<EngineSnapshot>('engine_undo_turn');
  }
  submitTurn() {
    return this.invoke<EngineSnapshot>('engine_submit_turn');
  }
  resign() {
    return this.invoke<EngineSnapshot>('engine_resign');
  }
  playAiTurn(difficulty: AiDifficulty) {
    return this.invoke<EngineSnapshot>('engine_play_ai', { difficulty });
  }
  hint(difficulty: AiDifficulty) {
    return this.invoke<Move | null>('engine_hint', { difficulty });
  }
}

type WasmMethod =
  | 'reset'
  | 'snapshot_json'
  | 'legal_moves_json'
  | 'make_move_json'
  | 'undo_move_json'
  | 'undo_turn_json'
  | 'submit_turn_json'
  | 'resign_json'
  | 'play_ai_turn_json'
  | 'hint_json';

/** Methods that can run for a noticeable time and may be cancelled. */
const HEAVY_METHODS: ReadonlySet<WasmMethod> = new Set(['play_ai_turn_json', 'hint_json']);

interface WasmTransport {
  call(method: WasmMethod, args: unknown[]): Promise<string>;
  /** True while a cancellable long-running request is in flight. */
  isBusy(): boolean;
  /** Abandons in-flight work (rejecting it with CancelledError) and starts a fresh engine. */
  restart(): Promise<void>;
}

interface PendingCall {
  resolve: (value: string) => void;
  reject: (err: Error) => void;
  heavy: boolean;
}

class WorkerTransport implements WasmTransport {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, PendingCall>();

  static async create(): Promise<WorkerTransport> {
    const transport = new WorkerTransport();
    await transport.spawn();
    return transport;
  }

  private spawn(): Promise<void> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), {
        type: 'module',
      });
      const fail = (message: string) => {
        clearTimeout(timer);
        worker.terminate();
        reject(new Error(message));
      };
      const timer = setTimeout(() => fail('Engine worker took too long to start.'), 15000);
      worker.onerror = (e) => fail(e.message || 'Engine worker failed to start.');
      worker.onmessage = (e: MessageEvent) => {
        const msg = e.data as { type?: string; error?: string };
        if (msg.type === 'ready') {
          clearTimeout(timer);
          worker.onerror = null;
          worker.onmessage = (ev: MessageEvent) => this.onResponse(ev.data);
          this.worker = worker;
          resolve();
        } else if (msg.type === 'init-error') {
          fail(msg.error ?? 'Engine failed to initialise.');
        }
      };
    });
  }

  private onResponse(msg: { id: number; ok: boolean; result?: string; error?: string }) {
    const call = this.pending.get(msg.id);
    if (!call) return;
    this.pending.delete(msg.id);
    if (msg.ok) call.resolve(msg.result ?? '');
    else call.reject(new Error(msg.error ?? 'Unknown engine error.'));
  }

  call(method: WasmMethod, args: unknown[]): Promise<string> {
    const worker = this.worker;
    if (!worker) return Promise.reject(new Error('Engine worker is not running.'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, heavy: HEAVY_METHODS.has(method) });
      worker.postMessage({ id, method, args });
    });
  }

  isBusy(): boolean {
    for (const call of this.pending.values()) if (call.heavy) return true;
    return false;
  }

  async restart(): Promise<void> {
    this.worker?.terminate();
    this.worker = null;
    for (const call of this.pending.values()) call.reject(new CancelledError());
    this.pending.clear();
    await this.spawn();
  }
}

interface WasmInstance {
  [method: string]: unknown;
}

class MainThreadTransport implements WasmTransport {
  constructor(private readonly instance: WasmInstance) {}

  async call(method: WasmMethod, args: unknown[]): Promise<string> {
    const fn = this.instance[method] as (...a: unknown[]) => string;
    return fn.apply(this.instance, args);
  }

  isBusy(): boolean {
    // Calls are synchronous here, so nothing can be in flight when another call starts.
    return false;
  }

  async restart(): Promise<void> {}
}

class WasmBridge implements ForkmateBridge {
  constructor(
    readonly backend: 'wasm-worker' | 'wasm',
    private readonly transport: WasmTransport,
  ) {}

  private async json<T>(method: WasmMethod, ...args: unknown[]): Promise<T> {
    return JSON.parse(await this.transport.call(method, args)) as T;
  }

  async reset(variant: VariantId) {
    // Don't make a New Game wait for an AI search that nobody needs any more.
    if (this.transport.isBusy()) await this.transport.restart();
    return this.json<EngineSnapshot>('reset', variant);
  }
  getSnapshot() {
    return this.json<EngineSnapshot>('snapshot_json');
  }
  legalMovesFor(from: Coord4D) {
    return this.json<Move[]>('legal_moves_json', from.l, from.t, from.x, from.y);
  }
  makeMove(mv: Move) {
    const { from, to } = mv;
    return this.json<EngineSnapshot>(
      'make_move_json',
      from.l,
      from.t,
      from.x,
      from.y,
      to.l,
      to.t,
      to.x,
      to.y,
      mv.promotion ?? undefined,
    );
  }
  undoMove() {
    return this.json<EngineSnapshot>('undo_move_json');
  }
  undoTurn() {
    return this.json<EngineSnapshot>('undo_turn_json');
  }
  submitTurn() {
    return this.json<EngineSnapshot>('submit_turn_json');
  }
  resign() {
    return this.json<EngineSnapshot>('resign_json');
  }
  playAiTurn(difficulty: AiDifficulty) {
    return this.json<EngineSnapshot>('play_ai_turn_json', difficulty);
  }
  hint(difficulty: AiDifficulty) {
    return this.json<Move | null>('hint_json', difficulty);
  }
}

let cachedBridge: Promise<ForkmateBridge> | null = null;

export function loadEngineBridge(initialVariant: VariantId = 'Standard'): Promise<ForkmateBridge> {
  if (cachedBridge) return cachedBridge;

  cachedBridge = (async (): Promise<ForkmateBridge> => {
    if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
      const bridge = new TauriNativeBridge();
      await bridge.reset(initialVariant);
      return bridge;
    }

    if (typeof Worker !== 'undefined') {
      try {
        const bridge = new WasmBridge('wasm-worker', await WorkerTransport.create());
        await bridge.reset(initialVariant);
        return bridge;
      } catch (err) {
        console.warn('Forkmate: engine worker unavailable, running on the main thread.', err);
      }
    }

    const wasmMod = await import('../wasm/forkmate_wasm.js');
    await wasmMod.default();
    const instance = new wasmMod.WasmForkmate(initialVariant) as unknown as WasmInstance;
    return new WasmBridge('wasm', new MainThreadTransport(instance));
  })();

  cachedBridge.catch(() => {
    // Allow a retry after a failed load.
    cachedBridge = null;
  });

  return cachedBridge;
}
