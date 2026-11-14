//! SQLite schema and repository adapter for Project.

mod repository_of_project;
mod schema;

pub use repository_of_project::SqliteRepositoryOfProject;
pub use schema::TABLE_OF_PROJECTS;
