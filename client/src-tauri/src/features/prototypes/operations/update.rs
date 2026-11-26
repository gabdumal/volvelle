use sqlx::SqlitePool;

use crate::shared::domain::ids::{IdOfProject, IdOfPrototype};

use super::super::{
    errors::ErrorOfPrototype,
    model::SummaryOfPrototype,
    persistence,
    validation::{NameOfPrototype, NotesOfPrototype},
};

pub async fn update_prototype(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
) -> Result<SummaryOfPrototype, ErrorOfPrototype> {
    let name = NameOfPrototype::try_new(name.as_ref().to_owned())?;
    let notes = NotesOfPrototype::try_new(notes.as_ref().to_owned())?;

    persistence::update_prototype_metadata(database, id_of_project, id_of_prototype, &name, &notes)
        .await?;

    Ok(SummaryOfPrototype {
        id: id_of_prototype,
        id_of_project,
        name,
        notes,
    })
}
