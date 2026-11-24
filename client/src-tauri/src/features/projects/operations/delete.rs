use sqlx::SqlitePool;

use crate::shared::domain::ids::IdOfProject;

use super::super::{errors::ErrorOfProject, persistence};

pub async fn delete_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<(), ErrorOfProject> {
    persistence::delete_project(database, id_of_project).await
}
