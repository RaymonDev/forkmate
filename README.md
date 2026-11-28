# Forkmate

Open-source 5D chess with multiverse time travel. Pieces move across the board, back through time and onto parallel timelines. The rules engine is written in Rust and runs in your browser through WebAssembly.

**Play online: [raymondev.github.io/forkmate](https://raymondev.github.io/forkmate/)**

![Forkmate: three timelines at The Present](assets/screenshot.png)

## Run it

You need [Rust](https://rustup.rs) and [Node.js](https://nodejs.org) 20 or newer.

```bash
rustup target add wasm32-unknown-unknown
cd web
npm install
npm run wasm    # build the Rust engine for the browser
npm run dev     # then open http://localhost:5173
```

`npm run build` creates a static site in `web/dist/`. Run `npm run wasm` again after changing anything in `crates/`.

## How to play

- Every board is one moment of one timeline. Time runs left to right; timelines stack top to bottom.
- On your turn, move on every board marked **YOUR MOVE** (they sit in the amber column, *The Present*). Your turn is submitted automatically once they all have a move; switch off *Submit automatically* to confirm turns yourself with **Submit** or `Enter`.
- Moving a piece onto a past board creates a new timeline.
- A King is in check if any enemy piece could capture it on any board, including in the past.
- Stuck? Press `H` for a hint. The guided tour and the **Rules** tab explain the rest.

Six variants (Standard, Turn Zero, Miniature 5×5, Small 6×6, Simple 6×6 and Fairy), two players on one device or against the computer at three strengths, plus light and dark themes.

## Project layout

| Folder | Contents |
| --- | --- |
| `crates/forkmate-core` | Rules engine and computer player (pure Rust) |
| `crates/forkmate-wasm` | WebAssembly bindings for the browser |
| `web` | Interface (React, TypeScript, canvas) |
| `src-tauri` | Optional desktop app ([Tauri](https://tauri.app)) |

## Tests

```bash
cargo test --workspace
```

## Deployment

Every push to `main` builds the site and publishes it to GitHub Pages ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)). One-time setup: in the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.

## Desktop app (optional)

```bash
cargo install tauri-cli --version "^2"
cargo tauri dev
```

## License

[MIT](LICENSE)
