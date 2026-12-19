use sqlx::SqlitePool;

use crate::{
    features::variants::materialization::{ServiceForLudiiGame, materialize_automatic_variants},
    shared::domain::ids::IdOfProject,
};

use super::super::{
    errors::ErrorOfPrototype,
    model::{AttributesOfPrototype, Prototype},
    persistence,
};

/// Creates a prototype, persists its immutable Ludii inspection, and attempts
/// to compile only the default and named origin definition base configurations.
///
/// Inspection and compilation happen before opening the SQLite write transaction.
/// The subsequent prototype, inspection, origin definition, and successful base
/// Variant inserts are atomic; failed base compilations are recorded in structured logs.
pub async fn create_prototype_for_project<S>(
    database: &SqlitePool,
    ludii_service: S,
    id_of_project: IdOfProject,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
    name_of_source_file: impl Into<String>,
    content: impl Into<String>,
) -> Result<Prototype, ErrorOfPrototype>
where
    S: ServiceForLudiiGame + Send + 'static,
{
    let prototype = Prototype::build(AttributesOfPrototype {
        id_of_project,
        name: name.as_ref().to_owned(),
        notes: notes.as_ref().to_owned(),
        name_of_source_file: name_of_source_file.into(),
        content: content.into(),
    })?;

    // Fail early for obvious relational/name conflicts instead of spending time
    // launching Ludii for a prototype that cannot be inserted.
    persistence::ensure_project_exists(database, id_of_project).await?;
    persistence::ensure_prototype_name_is_available(database, id_of_project, prototype.name())
        .await?;

    let id_of_prototype = *prototype.id();
    let content_of_source = prototype.content().as_ref().to_owned();
    let generated_materialization = tauri::async_runtime::spawn_blocking(move || {
        materialize_automatic_variants(&ludii_service, id_of_prototype, &content_of_source)
    })
    .await
    .map_err(|error| {
        ErrorOfPrototype::GenerationFailureOfAutomaticVariantMaterialization(format!(
            "the materialization worker did not complete: {error}"
        ))
    })?
    .map_err(|error| {
        ErrorOfPrototype::GenerationFailureOfAutomaticVariantMaterialization(error.to_string())
    })?;

    persistence::insert_prototype_with_automatic_materialization(
        database,
        &prototype,
        &generated_materialization,
    )
    .await?;

    Ok(prototype)
}
