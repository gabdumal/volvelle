use sqlx::SqlitePool;

use crate::shared::domain::ids::{IdOfProject, IdOfPrototype};

use super::super::{errors::ErrorOfPrototype, model::Prototype, persistence};

pub async fn get_prototype(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
) -> Result<Prototype, ErrorOfPrototype> {
    persistence::get_prototype(database, id_of_project, id_of_prototype).await
}
