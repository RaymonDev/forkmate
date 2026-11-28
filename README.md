<div align="center">

<img src="assets/forkmate-hero.png" alt="Forkmate — Open-Source 5D Chess with Multiverse Time Travel" width="100%" />

# Forkmate

**Open-source 5D Chess with Multiverse Time Travel — built in Rust for the Web and Native Desktop.**

[![License: MIT](https://img.shields.io/badge/License-MIT-81b64c.svg?style=flat-square)](LICENSE)
[![Engine: Rust](https://img.shields.io/badge/Engine-Rust%20%2B%20WASM-d4a359.svg?style=flat-square)](crates/forkmate-core)
[![Desktop: Tauri v2](https://img.shields.io/badge/Desktop-Windows%20%7C%20macOS%20%7C%20Linux-38bdf8.svg?style=flat-square)](src-tauri)
[![CI](https://img.shields.io/github/actions/workflow/status/RaymonDev/forkmate/ci.yml?label=CI&style=flat-square)](.github/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/RaymonDev/forkmate?label=Download&color=a855f7&style=flat-square)](https://github.com/RaymonDev/forkmate/releases/latest)

[Play Online](https://raymondev.github.io/forkmate/) · [Download](https://github.com/RaymonDev/forkmate/releases/latest) · [How to Play](#how-to-play) · [5D Rules](#faithful-5d-chess-mechanics) · [Architecture](#architecture) · [Contributing](CONTRIBUTING.md)

</div>

---

## Demo

<div align="center">

![Forkmate 5D chess gameplay demo](assets/forkmate-demo.gif)

**[Watch the full demo video, including the guided tour (45 s, 720p)](assets/forkmate-demo.mp4)**

</div>

*White's knight jumps into the past and forks timeline **+1L**; Black answers by forking **−1L**. Then a hint, two engine turns, and a zoom out over the whole multiverse.*

---

## Screenshots

<div align="center">

<img src="assets/forkmate-multiverse.png" alt="Three timelines at The Present, with two boards tagged YOUR MOVE and a hint arrow" width="100%" />

*Three timelines at **The Present** (gold column). White must move on both boards tagged **YOUR MOVE**, and the side panel tracks which boards are left; the gold arrow is a hint.*

<table>
  <tr>
    <td width="50%"><img src="assets/forkmate-time-travel.png" alt="Previewing a knight's jump into the past" /></td>
    <td width="50%"><img src="assets/forkmate-tutorial.png" alt="The first-run guided tour" /></td>
  </tr>
  <tr>
    <td><em>Hovering a 4D move previews it: the knight on +1L can leap back onto timeline 0L's past.</em></td>
    <td><em>A short guided tour greets new players and can be replayed any time.</em></td>
  </tr>
</table>

<img src="assets/forkmate-mobile.png" alt="Forkmate on a phone" width="260" />

*It works on phones too: drag to pan, pinch to zoom.*

</div>

---

## Why Forkmate?

Forkmate implements the complete mechanics of **5D Chess with Multiverse Time Travel** from first principles in a single, portable **Rust** core:

- **Learn as you play:** a guided 9-step tour on first launch, a one-click 5×5 practice game against a gentle AI, on-demand **hints**, a built-in rules reference, and plain-language messages that tell you what to do next.
- **Zero-server static web app:** the Rust engine compiles to a ~49 KB (gzipped) WebAssembly module that runs in a **Web Worker**, so the interface stays smooth even while the AI is thinking. Host it anywhere, including **GitHub Pages**.
- **Native desktop apps (Windows, macOS, Linux):** the same interface packaged with **Tauri v2**, calling the **native Rust engine** directly.
- **Built-in AI:** play a friend on one device, or the engine at three strengths (**Casual**, **Club**, **Master**).
- **Variants & fairy pieces:** **Standard 8×8**, **Turn Zero**, **Small 6×6**, **Miniature 5×5**, **Simple 6×6**, and **Fairy Multiverse** with the **Unicorn** (3D), **Dragon** (4D), **Princess** and **Brawn**.
- **Automated releases & deployments:** every push to `main` is tested, deployed to GitHub Pages, and published as a new **GitHub Release** with native installers (`.msi`/`.exe`, `.dmg`, `.AppImage`/`.deb`).

---

## How to Play

1. **Read the board.** Every board is one moment of one timeline. Time flows **left → right** (one column per player turn); parallel timelines stack **top to bottom** and are labelled `0L`, `+1L`, `−1L`, …
2. **Find your boards.** The gold column is **The Present**. Boards tagged **YOUR MOVE** (green glow) need a move this turn; **OPTIONAL** boards are ahead of The Present and may be played if you like. The side panel lists the boards you still have to play. Click one to jump to it.
3. **Move.** Click a piece: green dots are moves on the same board, blue squares are **4D moves** into the past or onto another timeline. Hover a blue square to preview the jump.
4. **Travel in time.** Landing on a past board forks a **new timeline** (purple line) and can pull The Present back, giving your opponent new boards to answer.
5. **Mind the checks.** A King is in check if any enemy piece could capture it on any board, including in the past. Red arrows show every threat; you can't submit until they're gone.
6. **Submit** with the button or `Enter`. Stuck? Press `H` for a hint, or open the **Rules** tab.

---

## Faithful 5D Chess Mechanics

Forkmate enforces the complete 4D ruleset `(L, T, X, Y)`:

| Mechanic | Implementation in `forkmate-core` |
| --- | --- |
| **4D Grid Coordinates** | Every board resides at `(timeline L, ply T)`. Moving 1 unit along the Time axis equals 1 full turn (2 plies, same player parity). |
| **The Present** | Computed dynamically as the minimum head ply across all **active** timelines. You must play on every required board at The Present before submitting your turn. |
| **Active vs. Inactive Timelines** | Enforces the official cap: a player's timelines remain active only up to `opponent_timelines + 1`. Excess branches become **Inactive** until the opponent branches too. |
| **Branching (`>>`) vs. Non-Branching (`>`)** | Jumping to any historical board forks a new parallel timeline (`+1L, +2L…` for White; `-1L, -2L…` for Black) and can pull **The Present** backward. Jumping to the head board of another timeline advances both timelines without branching. |
| **Check, Checkmate & Stalemate** | Detects threats from any head board against any friendly King across space, timelines, and the past — including true 5D escapes (e.g., escaping 2D Fool's Mate by time-traveling the King!). Checkmate is only declared when an exhaustive search proves no legal turn exists. |
| **4D Piece Movement** | **Rook** (1 axis) · **Bishop** (2 axes) · **Knight** (2+1 across any 2 axes) · **Queen/King** (1–4 axes; King 1 step + 2D castling) · **Pawn** (spatial rank + timeline forward, 2D & `(T, L)` diagonal captures, 2D en passant, promotion) · **Unicorn** (3 axes) · **Dragon** (4 axes) · **Princess** (1–2 axes) · **Brawn** (pawn with extra cross-dimensional captures). |
| **Staged Turns & Notation** | Stage multiple moves across boards, undo individual moves or entire turns, resign (and take it back), and copy the game in 5DPGN-style notation. |

---

## Controls

| Input | Action |
| --- | --- |
| `Click` a piece, then a target | Move (promotion asks for a piece: `Q` `R` `B` `N`) |
| `Drag` (one finger on touch) | Pan across the multiverse |
| `Mouse wheel` / `Pinch` | Zoom toward the cursor |
| `Enter` / `Space` | Submit the turn |
| `Z` / `Shift` + `Z` | Undo last staged move / undo the whole turn |
| `H` | Hint: highlights a suggested move |
| `C` / `F` | Center on The Present / fit the whole multiverse |
| `Arrow keys`, `+` / `−` | Pan and zoom with the keyboard |
| `Esc` | Clear selection, close dialogs |
| `?` | Show all shortcuts |

Clicking a move in the move list jumps the camera to the board it produced. Your variant, opponent, AI strength and colour are remembered between visits (stored only in your browser).

---

## The AI

The engine plays legal 5D chess, including time travel, branching, and escaping check across timelines, at a **beginner-to-casual** level:

- **Casual:** a narrow search with some randomness. A gentle opponent for learning.
- **Club:** a wider search plus a one-turn look-ahead at the opponent's best reply.
- **Master:** the widest search and look-ahead.

Each turn the AI enumerates promising complete turns (combinations of moves across all required boards), scores the resulting multiverse (material, centre control, pawn advancement, with inactive timelines weighted less), and plays any checkmate-in-one it can prove. If its heuristic search finds nothing, it falls back to an exhaustive legality search; if no legal turn exists the game ends as checkmate or stalemate, and if it cannot find one within its search budget it resigns.

Search budgets scale with the size of the multiverse, so turns typically take well under a second. In very large games (30+ timelines) a Master turn can take a few seconds; the interface stays responsive meanwhile. It does not plan more than one turn ahead or reason about long-term 5D strategy, so experienced players will beat it, and improvements are very welcome.

---

## Play Online & Downloads

### 1. Play in your browser
Play instantly with zero installation via GitHub Pages (auto-deployed on every push to `main`):

**[https://raymondev.github.io/forkmate/](https://raymondev.github.io/forkmate/)**

### 2. Download the desktop app (Windows, macOS, Linux)
Download the latest installer from **[GitHub Releases](https://github.com/RaymonDev/forkmate/releases/latest)**. A new release (`v0.1.1`, `v0.1.2`, …) is built and published automatically by GitHub Actions on every push to `main`:

| Platform | Artifacts Built Automatically |
| --- | --- |
| **Windows (x64)** | `.msi` & `.exe` (NSIS installer) |
| **macOS (Apple Silicon & Intel)** | `.dmg` & `.app` (`aarch64` + `x86_64`) |
| **Linux (x64)** | `.AppImage` & `.deb` |

---

## Architecture

```mermaid
flowchart LR
    Core["crates/forkmate-core<br/>(Pure Rust 5D Engine & AI)"]
    Wasm["crates/forkmate-wasm<br/>(wasm-bindgen)"]
    Worker["Web Worker<br/>(engine.worker.ts)"]
    Tauri["src-tauri<br/>(Tauri v2 Native Bridge)"]
    UI["web/<br/>(Vite + React + TypeScript + Canvas)"]
    Pages["GitHub Pages<br/>(Static Website)"]
    Releases["GitHub Releases<br/>(Win / macOS / Linux)"]

    Core --> Wasm --> Worker --> UI --> Pages
    Core --> Tauri --> Releases
    UI --> Tauri
```

The UI talks to the engine through a single promise-based bridge (`web/src/engine/bridge.ts`) that picks the best backend at startup: **Tauri IPC** in the desktop app, the **WASM engine in a Web Worker** in browsers, or the WASM engine on the main thread as a fallback. Every action returns a full JSON snapshot of the game, so the Rust engine is the single source of truth.

### Workspace layout
```text
forkmate/
├── crates/
│   ├── forkmate-core/        # Pure Rust 5D rules, check/checkmate search, variants, notation & AI
│   └── forkmate-wasm/        # WebAssembly bindings for the browser
├── web/src/
│   ├── engine/               # Engine bridge (Tauri / Web Worker / main thread), worker, types
│   ├── hooks/useGame.ts      # Game state and every engine call (stale results, errors, AI turns)
│   ├── canvas/               # Multiverse layout, renderer and the pan/zoom canvas component
│   └── components/           # Top bar, side panel, tutorial, dialogs, toasts
├── src-tauri/                # Tauri v2 desktop wrapper (native engine over IPC)
├── .github/workflows/        # CI, GitHub Pages deploy, and cross-platform releases
└── assets/                   # Hero banner, screenshots, gameplay demo video & GIF
```

---

## Building From Source

### Prerequisites
- **Rust** (stable) + WASM target:
  ```bash
  rustup target add wasm32-unknown-unknown
  ```
- **Node.js 20+** and **npm** (`wasm-pack` is installed as an npm dev dependency)

### Run locally in the browser
```bash
cd web
npm install
npm run wasm      # Compiles crates/forkmate-wasm to WebAssembly (into web/src/wasm/)
npm run dev       # Starts the Vite dev server at http://localhost:5173
```

### Build the static website
```bash
cd web
npm run wasm
npm run build     # Outputs a ready-to-host static site to web/dist/
```

### Run or bundle the desktop app (Rust + Tauri v2)
```bash
cargo install tauri-cli --version "^2"
cargo tauri dev     # Launch the desktop window with hot reload
cargo tauri build   # Produce a native installer for your OS
```

### Run the checks CI runs
```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cd web && npm run wasm && npm run build
```

---

## License

Forkmate is open-source software licensed under the [MIT License](LICENSE). Contributions, bug reports, new variants, and AI improvements are warmly welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
