# Contributing to Forkmate

Thank you for your interest in contributing to **Forkmate**!

## Architecture Overview

- `crates/forkmate-core`: Pure Rust 5D Chess rules engine, 4D move generator, active timeline / Present solver, checkmate detection, and AI search.
  - `check.rs` holds check detection and the exhaustive legal-turn search. Its "no legal turn" answer is used to declare checkmate, so keep it exhaustive: change move *ordering* freely, but never skip moves.
  - `ai.rs` holds the heuristic turn search. Every search is node-budgeted (scaled by multiverse size via `scaled_budget`) so turns stay responsive.
  - Boards are shared via `Arc` and are immutable once part of a timeline; `Board::set` is only for building a new board.
- `crates/forkmate-wasm`: `wasm-bindgen` wrapper compiling `forkmate-core` to WebAssembly for static web hosting (GitHub Pages).
- `web/`: Vite + React + TypeScript + HTML5 Canvas frontend.
  - `src/engine/bridge.ts` picks the backend (Tauri IPC, WASM in a Web Worker, or main-thread WASM).
  - `src/hooks/useGame.ts` owns game state and every engine call.
  - `src/canvas/` contains the layout math, the renderer and the pan/zoom canvas component.
  - `src/components/` contains the top bar, side panel, tutorial, dialogs and toasts.
- `src-tauri/`: Tauri v2 native desktop wrapper for Windows, macOS, and Linux, calling `forkmate-core` natively. Commands are `async` so the AI never blocks the window.

## Local Development

### Prerequisites
- Rust stable toolchain (`rustup target add wasm32-unknown-unknown`)
- Node.js 20+ and npm

### Run Rust Tests
```bash
cargo test --workspace
```

### Run Static Web Version Locally
```bash
cd web
npm install
npm run wasm
npm run dev
```

After changing anything in `crates/`, run `npm run wasm` again so the browser build picks it up.

### Run Native Desktop App Locally (Tauri v2)
```bash
cargo install tauri-cli --version "^2"
cargo tauri dev
```

### Seeing the tutorial again
The first-run tour is remembered in `localStorage` (`forkmate.tutorialDone.v1`). Replay it from the graduation-cap button in the top bar, or clear site data.

## Pull Request Guidelines
1. Keep rules changes in `crates/forkmate-core` covered by unit tests.
2. Run `cargo test --workspace` and `cargo clippy --workspace --all-targets -- -D warnings`.
3. Run `npm run wasm && npm run build` inside `web/` to ensure TypeScript and Vite build cleanly.
