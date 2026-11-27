use sqlx::SqlitePool;
use tempfile::TempDir;
use volvelle_lib::features::variants::catalogue::{
    GameCompilationDto, GameInspectionDto, GameMetadataDto, LudiiGameService,
};

use volvelle_lib::infrastructure::database::connect_database;

pub async fn temporary_database() -> (TempDir, SqlitePool) {
    let directory = tempfile::tempdir().expect("temporary database directory should be created");
    let path = directory.path().join("volvelle.sqlite3");
    let database = connect_database(&path)
        .await
        .expect("temporary SQLite database should be initialized");
    (directory, database)
}

/// Deterministic Ludii test double for Prototype CRUD integration tests.
///
/// These tests exercise Prototype persistence and lifecycle rather than Ludii
/// parsing, so a game without option categories is sufficient: inspection
/// yields one empty candidate and compilation succeeds with no overrides.
#[derive(Debug, Clone, Copy, Default)]
pub struct NoOptionsLudiiService;

impl LudiiGameService for NoOptionsLudiiService {
    fn inspect_game(&self, _source_content: &str) -> Result<GameInspectionDto, String> {
        Ok(GameInspectionDto {
            game_metadata: GameMetadataDto::default(),
            default_effective_options: Vec::new(),
            option_categories: Vec::new(),
            rulesets: Vec::new(),
        })
    }

    fn compile_game(
        &self,
        _source_content: &str,
        option_settings: &[String],
    ) -> Result<GameCompilationDto, String> {
        Ok(GameCompilationDto {
            successful: true,
            requested_options: option_settings.to_vec(),
            effective_options: Vec::new(),
            game_metadata: Some(GameMetadataDto::default()),
            diagnostics: Vec::new(),
        })
    }
}
