use std::sync::Mutex;

use forkmate_core::types::{AiDifficulty, Coord4D, Move, Variant};
use forkmate_core::{EngineSnapshot, GameEngine};
use tauri::State;

struct AppState {
    engine: Mutex<GameEngine>,
}

// All commands are `async` so Tauri runs them off the main thread. Synchronous commands run on
// the UI thread, which froze the whole window while the AI was searching.

#[tauri::command(async)]
fn engine_reset(state: State<'_, AppState>, variant: String) -> Result<EngineSnapshot, String> {
    let mut eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    let v = Variant::from_id(&variant).unwrap_or(Variant::Standard);
    eng.reset(v);
    Ok(eng.snapshot())
}

#[tauri::command(async)]
fn engine_snapshot(state: State<'_, AppState>) -> Result<EngineSnapshot, String> {
    let eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    Ok(eng.snapshot())
}

#[tauri::command(async)]
fn engine_legal_moves(state: State<'_, AppState>, from: Coord4D) -> Result<Vec<Move>, String> {
    let eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    Ok(eng.legal_moves_for(from))
}

#[tauri::command(async)]
fn engine_make_move(state: State<'_, AppState>, mv: Move) -> Result<EngineSnapshot, String> {
    let mut eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    eng.make_move(mv)?;
    Ok(eng.snapshot())
}

#[tauri::command(async)]
fn engine_undo_move(state: State<'_, AppState>) -> Result<EngineSnapshot, String> {
    let mut eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    eng.undo_staged_move();
    Ok(eng.snapshot())
}

#[tauri::command(async)]
fn engine_undo_turn(state: State<'_, AppState>) -> Result<EngineSnapshot, String> {
    let mut eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    eng.undo_turn();
    Ok(eng.snapshot())
}

#[tauri::command(async)]
fn engine_submit_turn(state: State<'_, AppState>) -> Result<EngineSnapshot, String> {
    let mut eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    eng.submit_turn()?;
    Ok(eng.snapshot())
}

#[tauri::command(async)]
fn engine_resign(state: State<'_, AppState>) -> Result<EngineSnapshot, String> {
    let mut eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    eng.resign()?;
    Ok(eng.snapshot())
}

#[tauri::command(async)]
fn engine_play_ai(state: State<'_, AppState>, difficulty: String) -> Result<EngineSnapshot, String> {
    let mut eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    let diff = AiDifficulty::parse(&difficulty);
    eng.play_ai_turn(diff)?;
    Ok(eng.snapshot())
}

#[tauri::command(async)]
fn engine_hint(state: State<'_, AppState>, difficulty: String) -> Result<Option<Move>, String> {
    let eng = state.engine.lock().map_err(|_| "Engine lock poisoned")?;
    Ok(eng.hint(AiDifficulty::parse(&difficulty)))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState {
            engine: Mutex::new(GameEngine::new(Variant::Standard)),
        })
        .invoke_handler(tauri::generate_handler![
            engine_reset,
            engine_snapshot,
            engine_legal_moves,
            engine_make_move,
            engine_undo_move,
            engine_undo_turn,
            engine_submit_turn,
            engine_resign,
            engine_play_ai,
            engine_hint
        ])
        .run(tauri::generate_context!())
        .expect("error while running Forkmate desktop application");
}
