//! SQLite database setup and shared connection-pool infrastructure.

mod database;
mod identifier;

pub use database::{DatabaseInitializationError, connect_database};
pub use identifier::SqliteIdentifier;
