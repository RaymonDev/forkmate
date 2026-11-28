# Contributing to Forkmate

Thanks for helping out! See the [README](README.md) for setup.

## Where things live

- `crates/forkmate-core`: the rules engine and computer player.
  - `check.rs` has check detection and the exhaustive legal-turn search. Its "no legal turn" answer is used to declare checkmate, so keep it exhaustive: change move *ordering* freely, but never skip moves.
  - `ai.rs` is node-budgeted (scaled by multiverse size) so computer turns stay responsive.
  - Boards are shared via `Arc` and never change once played; `Board::set` is only for building a new board.
- `crates/forkmate-wasm`: WebAssembly bindings.
- `web/src`:
  - `engine/bridge.ts` picks the backend: Tauri IPC on desktop, otherwise WebAssembly in a Web Worker (main thread as a fallback).
  - `hooks/useGame.ts` owns game state and every engine call.
  - `canvas/` holds the layout maths, the renderer (with its light and dark palettes) and the pan/zoom component.
  - `components/` holds the top bar, side panel, dialogs, tutorial and toasts.
  - `index.css` defines the design tokens for both themes.
- `src-tauri`: optional desktop wrapper.

## Before opening a pull request

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cd web && npm run wasm && npm run build
```

Rules changes in `crates/forkmate-core` should come with a unit test. To see the first-run tour again, use the graduation-cap button or clear the site's storage.
