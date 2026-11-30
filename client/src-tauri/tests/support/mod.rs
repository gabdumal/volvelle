use sqlx::SqlitePool;
use tempfile::TempDir;
use volvelle_lib::features::variants::catalogue::{
    DtoOfCompilationOfGame, DtoOfInspectionOfGame, DtoOfMetadataOfGame, ServiceForLudiiGame,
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

impl ServiceForLudiiGame for NoOptionsLudiiService {
    fn inspect_game(&self, _content_of_source: &str) -> Result<DtoOfInspectionOfGame, String> {
        Ok(DtoOfInspectionOfGame {
            metadata_of_game: DtoOfMetadataOfGame::default(),
            default_options_in_effect: Vec::new(),
            categories_of_options: Vec::new(),
            rulesets: Vec::new(),
        })
    }

    fn compile_game(
        &self,
        _content_of_source: &str,
        settings_of_options: &[String],
    ) -> Result<DtoOfCompilationOfGame, String> {
        Ok(DtoOfCompilationOfGame {
            success_of_compilation: true,
            options_of_request: settings_of_options.to_vec(),
            options_in_effect: Vec::new(),
            metadata_of_game: Some(DtoOfMetadataOfGame::default()),
            diagnostics: Vec::new(),
        })
    }
}
