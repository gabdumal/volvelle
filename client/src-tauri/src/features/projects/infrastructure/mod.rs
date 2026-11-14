//! SQLite persistence implementation for the Projects feature.

pub mod sqlite;
mod sqlite_project_repository;

pub use sqlite_project_repository::SqliteProjectRepository;
