use sqlx::SqlitePool;

use crate::shared::domain::ids::IdOfProject;

use super::super::{
    errors::ErrorOfProject,
    model::{ChangesOfProject, Project},
    persistence,
};

pub async fn update_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
) -> Result<Project, ErrorOfProject> {
    let mut project = persistence::get_project(database, id_of_project).await?;
    project.update(ChangesOfProject {
        name: name.as_ref().to_owned(),
        notes: notes.as_ref().to_owned(),
    })?;
    persistence::update_project(database, &project).await?;
    Ok(project)
}
