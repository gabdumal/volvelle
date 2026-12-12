use sqlx::{FromRow, SqlitePool};

use crate::shared::domain::{
    canonical_name::key_of_canonical_name,
    ids::{IdOfProject, IdOfPrototype},
};

use super::{
    errors::ErrorOfPrototype,
    model::{AttributesOfPrototype, Prototype, SummaryOfPrototype},
    validation::{NameOfPrototype, NotesOfPrototype},
};

#[derive(Debug, FromRow)]
struct RowOfPrototype {
    id: String,
    id_of_project: String,
    name: String,
    key_of_name: String,
    notes: String,
    name_of_source_file: String,
    content: String,
}

#[derive(Debug, FromRow)]
struct RowOfPrototypeSummary {
    id: String,
    id_of_project: String,
    name: String,
    key_of_name: String,
    notes: String,
}

pub async fn ensure_prototype_name_is_available(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    name: &NameOfPrototype,
) -> Result<(), ErrorOfPrototype> {
    let is_duplicate = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS(SELECT 1 FROM prototypes WHERE id_of_project = ? AND key_of_name = ?)",
    )
    .bind(id_of_project.to_string())
    .bind(key_of_canonical_name(name.as_ref()))
    .fetch_one(database)
    .await
    .map_err(ErrorOfPrototype::StorageFailure)?;

    if is_duplicate != 0 {
        return Err(ErrorOfPrototype::DuplicateName);
    }

    Ok(())
}

/// Persists the prototype and its generated variant materialization atomically.
/// Materialization generation must already have completed before this function is called;
/// no Ludii/JVM work is performed while the SQLite write transaction is open.
pub async fn insert_prototype_with_automatic_materialization(
    database: &SqlitePool,
    prototype: &Prototype,
    materialization: &crate::features::variants::materialization::PartsOfAutomaticVariantMaterialization,
) -> Result<(), ErrorOfPrototype> {
    if materialization.id_of_prototype != *prototype.id() {
        return Err(
            ErrorOfPrototype::PersistenceFailureOfAutomaticVariantMaterialization(
                "generated materialization belongs to a different prototype".to_owned(),
            ),
        );
    }

    let mut transaction = database
        .begin()
        .await
        .map_err(ErrorOfPrototype::StorageFailure)?;

    sqlx::query(
        "INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(prototype.id().to_string())
    .bind(prototype.id_of_project().to_string())
    .bind(prototype.name().as_ref())
    .bind(key_of_canonical_name(prototype.name().as_ref()))
    .bind(prototype.notes().as_ref())
    .bind(prototype.name_of_source_file().as_ref())
    .bind(prototype.content().as_ref())
    .execute(&mut *transaction)
    .await
    .map_err(map_write_error)?;

    crate::features::variants::persistence::insert_automatic_materialization(
        &mut transaction,
        materialization,
    )
    .await
    .map_err(|error| {
        ErrorOfPrototype::PersistenceFailureOfAutomaticVariantMaterialization(error.to_string())
    })?;

    transaction
        .commit()
        .await
        .map_err(ErrorOfPrototype::StorageFailure)?;

    Ok(())
}

pub async fn get_prototype(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
) -> Result<Prototype, ErrorOfPrototype> {
    ensure_project_exists(database, id_of_project).await?;

    let row = sqlx::query_as::<_, RowOfPrototype>(
        "SELECT id, id_of_project, name, key_of_name, notes, name_of_source_file, content FROM prototypes WHERE id = ? AND id_of_project = ?",
    )
    .bind(id_of_prototype.to_string())
    .bind(id_of_project.to_string())
    .fetch_optional(database)
    .await
    .map_err(ErrorOfPrototype::StorageFailure)?
    .ok_or(ErrorOfPrototype::PrototypeNotFound)?;

    build_prototype_from_row(row)
}

pub async fn list_prototype_summaries_of_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Vec<SummaryOfPrototype>, ErrorOfPrototype> {
    ensure_project_exists(database, id_of_project).await?;

    let rows = sqlx::query_as::<_, RowOfPrototypeSummary>(
        "SELECT id, id_of_project, name, key_of_name, notes FROM prototypes WHERE id_of_project = ? ORDER BY key_of_name, id",
    )
    .bind(id_of_project.to_string())
    .fetch_all(database)
    .await
    .map_err(ErrorOfPrototype::StorageFailure)?;

    rows.into_iter()
        .map(build_summary_of_prototype_from_row)
        .collect()
}

pub async fn update_prototype_metadata(
    database: &SqlitePool,
    prototype: &Prototype,
) -> Result<(), ErrorOfPrototype> {
    ensure_project_exists(database, *prototype.id_of_project()).await?;

    let result = sqlx::query(
        "UPDATE prototypes SET name = ?, key_of_name = ?, notes = ?, name_of_source_file = ? WHERE id = ? AND id_of_project = ?",
    )
    .bind(prototype.name().as_ref())
    .bind(key_of_canonical_name(prototype.name().as_ref()))
    .bind(prototype.notes().as_ref())
    .bind(prototype.name_of_source_file().as_ref())
    .bind(prototype.id().to_string())
    .bind(prototype.id_of_project().to_string())
    .execute(database)
    .await
    .map_err(map_write_error)?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfPrototype::PrototypeNotFound);
    }

    Ok(())
}

pub async fn delete_prototype(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
) -> Result<(), ErrorOfPrototype> {
    ensure_project_exists(database, id_of_project).await?;

    let result = sqlx::query("DELETE FROM prototypes WHERE id = ? AND id_of_project = ?")
        .bind(id_of_prototype.to_string())
        .bind(id_of_project.to_string())
        .execute(database)
        .await
        .map_err(ErrorOfPrototype::StorageFailure)?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfPrototype::PrototypeNotFound);
    }

    Ok(())
}

pub(crate) async fn ensure_project_exists(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<(), ErrorOfPrototype> {
    let exists = sqlx::query_scalar::<_, i64>("SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?)")
        .bind(id_of_project.to_string())
        .fetch_one(database)
        .await
        .map_err(ErrorOfPrototype::StorageFailure)?;

    if exists == 0 {
        return Err(ErrorOfPrototype::ProjectNotFound);
    }

    Ok(())
}

fn build_prototype_from_row(row: RowOfPrototype) -> Result<Prototype, ErrorOfPrototype> {
    let id_of_prototype = row.id.parse::<IdOfPrototype>().map_err(|error| {
        ErrorOfPrototype::InvalidStoredData(format!("invalid prototype identifier: {error}"))
    })?;
    let id_of_project = row.id_of_project.parse::<IdOfProject>().map_err(|error| {
        ErrorOfPrototype::InvalidStoredData(format!("invalid parent project identifier: {error}"))
    })?;

    let name_of_stored_prototype = row.name;
    let name_of_source_file_of_stored_prototype = row.name_of_source_file;
    let prototype = Prototype::reconstitute(
        id_of_prototype,
        AttributesOfPrototype {
            id_of_project,
            name: name_of_stored_prototype.clone(),
            notes: row.notes,
            name_of_source_file: name_of_source_file_of_stored_prototype.clone(),
            content: row.content,
        },
    )
    .map_err(|error| ErrorOfPrototype::InvalidStoredData(error.to_string()))?;

    if prototype.name().as_ref() != name_of_stored_prototype {
        return Err(ErrorOfPrototype::InvalidStoredData(
            "the stored prototype name is not normalized".to_owned(),
        ));
    }

    if prototype.name_of_source_file().as_ref() != name_of_source_file_of_stored_prototype {
        return Err(ErrorOfPrototype::InvalidStoredData(
            "the stored prototype source filename is not normalized".to_owned(),
        ));
    }

    if key_of_canonical_name(&name_of_stored_prototype) != row.key_of_name {
        return Err(ErrorOfPrototype::InvalidStoredData(
            "the stored prototype name key does not match its name".to_owned(),
        ));
    }

    Ok(prototype)
}

fn build_summary_of_prototype_from_row(
    row: RowOfPrototypeSummary,
) -> Result<SummaryOfPrototype, ErrorOfPrototype> {
    let id = row.id.parse::<IdOfPrototype>().map_err(|error| {
        ErrorOfPrototype::InvalidStoredData(format!("invalid prototype identifier: {error}"))
    })?;
    let id_of_project = row.id_of_project.parse::<IdOfProject>().map_err(|error| {
        ErrorOfPrototype::InvalidStoredData(format!("invalid parent project identifier: {error}"))
    })?;

    let name_of_stored_prototype = row.name;
    let name = NameOfPrototype::try_new(name_of_stored_prototype.clone())
        .map_err(|error| ErrorOfPrototype::InvalidStoredData(error.to_string()))?;
    let notes = NotesOfPrototype::try_new(row.notes)
        .map_err(|error| ErrorOfPrototype::InvalidStoredData(error.to_string()))?;

    if name.as_ref() != name_of_stored_prototype {
        return Err(ErrorOfPrototype::InvalidStoredData(
            "the stored prototype name is not normalized".to_owned(),
        ));
    }

    if key_of_canonical_name(&name_of_stored_prototype) != row.key_of_name {
        return Err(ErrorOfPrototype::InvalidStoredData(
            "the stored prototype name key does not match its name".to_owned(),
        ));
    }

    Ok(SummaryOfPrototype {
        id,
        id_of_project,
        name,
        notes,
    })
}

fn map_write_error(error: sqlx::Error) -> ErrorOfPrototype {
    // Only this composite index represents a duplicate name within one project.
    const UNIQUE_CONSTRAINT_OF_PROTOTYPE_NAME: &str =
        "UNIQUE constraint failed: prototypes.id_of_project, prototypes.key_of_name";

    if let Some(database_error) = error.as_database_error() {
        if database_error.is_unique_violation()
            && database_error.message() == UNIQUE_CONSTRAINT_OF_PROTOTYPE_NAME
        {
            return ErrorOfPrototype::DuplicateName;
        }
        if database_error.is_foreign_key_violation() {
            return ErrorOfPrototype::ProjectNotFound;
        }
    }

    ErrorOfPrototype::StorageFailure(error)
}

#[cfg(test)]
mod tests;
