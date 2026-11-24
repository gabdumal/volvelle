use sqlx::SqlitePool;

use crate::shared::domain::ids::IdOfProject;

use super::super::{errors::ErrorOfProject, model::Project, persistence};

pub async fn get_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Project, ErrorOfProject> {
    persistence::get_project(database, id_of_project).await
}
