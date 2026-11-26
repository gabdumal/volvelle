use sqlx::SqlitePool;

use crate::shared::domain::ids::IdOfProject;

use super::super::{errors::ErrorOfProject, model::Project, persistence};

pub async fn update_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
) -> Result<Project, ErrorOfProject> {
    let mut project = persistence::get_project(database, id_of_project).await?;
    project.update(name, notes)?;
    persistence::update_project(database, &project).await?;
    Ok(project)
}
