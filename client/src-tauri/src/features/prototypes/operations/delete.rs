use sqlx::SqlitePool;

use crate::shared::domain::ids::{IdOfProject, IdOfPrototype};

use super::super::{errors::ErrorOfPrototype, persistence};

pub async fn delete_prototype(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
) -> Result<(), ErrorOfPrototype> {
    persistence::delete_prototype(database, id_of_project, id_of_prototype).await
}
