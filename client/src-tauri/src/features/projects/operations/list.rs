use sqlx::SqlitePool;

use super::super::{errors::ErrorOfProject, model::Project, persistence};

pub async fn list_projects(database: &SqlitePool) -> Result<Vec<Project>, ErrorOfProject> {
    persistence::list_projects(database).await
}
