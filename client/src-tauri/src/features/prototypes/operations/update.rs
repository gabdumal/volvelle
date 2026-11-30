use sqlx::SqlitePool;

use crate::shared::domain::ids::{IdOfProject, IdOfPrototype};

use super::super::{
    errors::ErrorOfPrototype,
    model::{ChangesOfPrototype, SummaryOfPrototype},
    persistence,
};

pub async fn update_prototype(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
    name_of_source_file: impl Into<String>,
) -> Result<SummaryOfPrototype, ErrorOfPrototype> {
    let mut prototype =
        persistence::get_prototype(database, id_of_project, id_of_prototype).await?;
    prototype.update(ChangesOfPrototype {
        name: name.as_ref().to_owned(),
        notes: notes.as_ref().to_owned(),
        name_of_source_file: name_of_source_file.into(),
    })?;
    persistence::update_prototype_metadata(database, &prototype).await?;

    Ok(SummaryOfPrototype {
        id: *prototype.id(),
        id_of_project: *prototype.id_of_project(),
        name: prototype.name().clone(),
        notes: prototype.notes().clone(),
    })
}
