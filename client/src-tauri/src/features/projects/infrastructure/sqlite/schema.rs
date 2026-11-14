//! SQLite schema identifiers owned by the Projects persistence adapter.

use crate::infrastructure::persistence::sqlite::SqliteIdentifier;

pub const TABLE_OF_PROJECTS: SqliteIdentifier = SqliteIdentifier::new("projects");

#[cfg(test)]
mod tests {
    use super::TABLE_OF_PROJECTS;

    #[test]
    fn declares_the_projects_table_name() {
        assert_eq!(TABLE_OF_PROJECTS.as_str(), "projects");
    }
}
