use sqlx::SqlitePool;

use super::super::{
    errors::ErrorOfProject,
    model::{Project, ProjectAttributes},
    persistence,
};

pub async fn create_project(
    database: &SqlitePool,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
) -> Result<Project, ErrorOfProject> {
    let project = Project::build(ProjectAttributes {
        name: name.as_ref().to_owned(),
        notes: notes.as_ref().to_owned(),
    })?;
    persistence::insert_project(database, &project).await?;
    Ok(project)
}
