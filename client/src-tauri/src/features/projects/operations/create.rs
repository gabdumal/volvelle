use sqlx::SqlitePool;

use super::super::{errors::ErrorOfProject, model::Project, persistence};

pub async fn create_project(
    database: &SqlitePool,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
) -> Result<Project, ErrorOfProject> {
    let project = Project::create(name, notes)?;
    persistence::insert_project(database, &project).await?;
    Ok(project)
}
