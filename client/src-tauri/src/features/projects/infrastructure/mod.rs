//! Persistence and database setup for the Projects feature.

mod database;
mod sqlite_project_repository;

pub use database::DatabaseInitializationError;
pub use sqlite_project_repository::SqliteProjectRepository;
