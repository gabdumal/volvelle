use sqlx::SqlitePool;

use crate::shared::domain::ids::IdOfProject;

use super::super::{errors::ErrorOfPrototype, model::SummaryOfPrototype, persistence};

pub async fn list_prototypes_of_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Vec<SummaryOfPrototype>, ErrorOfPrototype> {
    persistence::list_prototype_summaries_of_project(database, id_of_project).await
}
