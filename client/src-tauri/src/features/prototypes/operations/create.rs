use sqlx::SqlitePool;

use crate::shared::domain::ids::IdOfProject;

use super::super::{errors::ErrorOfPrototype, model::Prototype, persistence};

pub async fn create_prototype_for_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
    source_file_name: impl Into<String>,
    content: impl Into<String>,
) -> Result<Prototype, ErrorOfPrototype> {
    let prototype = Prototype::create(id_of_project, name, notes, source_file_name, content)?;
    persistence::insert_prototype(database, &prototype).await?;
    Ok(prototype)
}
