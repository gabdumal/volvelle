//! SQLite database setup and shared connection-pool infrastructure.

mod database;

pub use database::{DatabaseInitializationError, connect_database};
