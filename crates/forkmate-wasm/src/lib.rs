use forkmate_core::types::{AiDifficulty, Coord4D, Move, PieceKind, Variant};
use forkmate_core::GameEngine;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmForkmate {
    engine: GameEngine,
}

#[wasm_bindgen]
impl WasmForkmate {
    #[wasm_bindgen(constructor)]
    pub fn new(variant_id: &str) -> Self {
        let variant = Variant::from_id(variant_id).unwrap_or(Variant::Standard);
        Self {
            engine: GameEngine::new(variant),
        }
    }

    pub fn reset(&mut self, variant_id: &str) -> String {
        let variant = Variant::from_id(variant_id).unwrap_or(Variant::Standard);
        self.engine.reset(variant);
        self.snapshot_json()
    }

    pub fn snapshot_json(&self) -> String {
        serde_json::to_string(&self.engine.snapshot()).unwrap_or_else(|_| "{}".to_string())
    }

    pub fn legal_moves_json(&self, l: i32, t: i32, x: i32, y: i32) -> String {
        let moves = self.engine.legal_moves_for(Coord4D::new(l, t, x, y));
        serde_json::to_string(&moves).unwrap_or_else(|_| "[]".to_string())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn make_move_json(
        &mut self,
        fl: i32,
        ft: i32,
        fx: i32,
        fy: i32,
        tl: i32,
        tt: i32,
        tx: i32,
        ty: i32,
        promotion: Option<String>,
    ) -> Result<String, JsValue> {
        let promo = promotion.as_deref().and_then(parse_promo);
        let mv = Move {
            from: Coord4D::new(fl, ft, fx, fy),
            to: Coord4D::new(tl, tt, tx, ty),
            promotion: promo,
        };
        self.engine
            .make_move(mv)
            .map_err(|e| JsValue::from_str(&e))?;
        Ok(self.snapshot_json())
    }

    pub fn undo_move_json(&mut self) -> String {
        self.engine.undo_staged_move();
        self.snapshot_json()
    }

    pub fn undo_turn_json(&mut self) -> String {
        self.engine.undo_turn();
        self.snapshot_json()
    }

    pub fn submit_turn_json(&mut self) -> Result<String, JsValue> {
        self.engine
            .submit_turn()
            .map_err(|e| JsValue::from_str(&e))?;
        Ok(self.snapshot_json())
    }

    pub fn play_ai_turn_json(&mut self, difficulty: &str) -> Result<String, JsValue> {
        let diff = AiDifficulty::parse(difficulty);
        self.engine
            .play_ai_turn(diff)
            .map_err(|e| JsValue::from_str(&e))?;
        Ok(self.snapshot_json())
    }

    pub fn resign_json(&mut self) -> Result<String, JsValue> {
        self.engine.resign().map_err(|e| JsValue::from_str(&e))?;
        Ok(self.snapshot_json())
    }

    /// Suggested next move as JSON (`null` when none is available).
    pub fn hint_json(&self, difficulty: &str) -> String {
        let hint = self.engine.hint(AiDifficulty::parse(difficulty));
        serde_json::to_string(&hint).unwrap_or_else(|_| "null".to_string())
    }
}

fn parse_promo(s: &str) -> Option<PieceKind> {
    match s {
        "Queen" => Some(PieceKind::Queen),
        "Rook" => Some(PieceKind::Rook),
        "Bishop" => Some(PieceKind::Bishop),
        "Knight" => Some(PieceKind::Knight),
        _ => None,
    }
}
