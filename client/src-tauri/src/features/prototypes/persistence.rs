use sqlx::{FromRow, SqlitePool};

use crate::shared::domain::{
    canonical_name::canonical_name_key,
    ids::{IdOfProject, IdOfPrototype},
};

use super::{
    errors::ErrorOfPrototype,
    model::{Prototype, PrototypeAttributes, SummaryOfPrototype},
    validation::{NameOfPrototype, NotesOfPrototype},
};

#[derive(Debug, FromRow)]
struct RowOfPrototype {
    id: String,
    id_of_project: String,
    name: String,
    name_key: String,
    notes: String,
    source_file_name: String,
    content: String,
}

#[derive(Debug, FromRow)]
struct RowOfSummaryOfPrototype {
    id: String,
    id_of_project: String,
    name: String,
    name_key: String,
    notes: String,
}

pub async fn ensure_prototype_name_is_available(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    name: &NameOfPrototype,
) -> Result<(), ErrorOfPrototype> {
    let is_duplicate = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS(SELECT 1 FROM prototypes WHERE id_of_project = ? AND name_key = ?)",
    )
    .bind(id_of_project.to_string())
    .bind(canonical_name_key(name.as_ref()))
    .fetch_one(database)
    .await
    .map_err(ErrorOfPrototype::StorageError)?;

    if is_duplicate != 0 {
        return Err(ErrorOfPrototype::NameIsDuplicate);
    }

    Ok(())
}

/// Persists the Prototype and its generated Variant catalogue atomically.
/// Catalogue generation must already have completed before this function is called;
/// no Ludii/JVM work is performed while the SQLite write transaction is open.
pub async fn insert_prototype_with_catalogue(
    database: &SqlitePool,
    prototype: &Prototype,
    catalogue: &crate::features::variants::catalogue::GeneratedVariantCatalogueParts,
) -> Result<(), ErrorOfPrototype> {
    if catalogue.id_of_prototype != *prototype.id() {
        return Err(ErrorOfPrototype::VariantCataloguePersistenceFailed(
            "generated catalogue belongs to a different Prototype".to_owned(),
        ));
    }

    let mut transaction = database
        .begin()
        .await
        .map_err(ErrorOfPrototype::StorageError)?;

    sqlx::query(
        "INSERT INTO prototypes (id, id_of_project, name, name_key, notes, source_file_name, content) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(prototype.id().to_string())
    .bind(prototype.id_of_project().to_string())
    .bind(prototype.name().as_ref())
    .bind(canonical_name_key(prototype.name().as_ref()))
    .bind(prototype.notes().as_ref())
    .bind(prototype.source_file_name().as_ref())
    .bind(prototype.content().as_ref())
    .execute(&mut *transaction)
    .await
    .map_err(map_write_error)?;

    crate::features::variants::persistence::insert_generated_catalogue(&mut transaction, catalogue)
        .await
        .map_err(|error| ErrorOfPrototype::VariantCataloguePersistenceFailed(error.to_string()))?;

    transaction
        .commit()
        .await
        .map_err(ErrorOfPrototype::StorageError)?;

    Ok(())
}

pub async fn get_prototype(
    database: &SqlitePool,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
) -> Result<Prototype, ErrorOfPrototype> {
    ensure_project_exists(database, id_of_project).await?;

    let row = sqlx::query_as::<_, RowOfPrototype>(
        "SELECT id, id_of_project, name, name_key, notes, source_file_name, content FROM prototypes WHERE id = ? AND id_of_project = ?",
    )
    .bind(id_of_prototype.to_string())
    .bind(id_of_project.to_string())
    .fetch_optional(database)
    .await
    .map_err(ErrorOfPrototype::StorageError)?
    .ok_or(ErrorOfPrototype::PrototypeWasNotFound)?;

    prototype_from_row(row)
}

pub async fn list_prototype_summaries_of_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Vec<SummaryOfPrototype>, ErrorOfPrototype> {
    ensure_project_exists(database, id_of_project).await?;

    let rows = sqlx::query_as::<_, RowOfSummaryOfPrototype>(
        "SELECT id, id_of_project, name, name_key, notes FROM prototypes WHERE id_of_project = ? ORDER BY name_key, id",
    )
    .bind(id_of_project.to_string())
    .fetch_all(database)
    .await
    .map_err(ErrorOfPrototype::StorageError)?;

    rows.into_iter().map(summary_from_row).collect()
}

pub async fn update_prototype_metadata(
    database: &SqlitePool,
    prototype: &Prototype,
) -> Result<(), ErrorOfPrototype> {
    ensure_project_exists(database, *prototype.id_of_project()).await?;

    let result = sqlx::query(
        "UPDATE prototypes SET name = ?, name_key = ?, notes = ?, source_file_name = ? WHERE id = ? AND id_of_project = ?",
    )
    .bind(prototype.name().as_ref())
    .bind(canonical_name_key(prototype.name().as_ref()))
    .bind(prototype.notes().as_ref())
    .bind(prototype.source_file_name().as_ref())
    .bind(prototype.id().to_string())
    .bind(prototype.id_of_project().to_string())
    .execute(database)
    .await
    .map_err(map_write_error)?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfPrototype::PrototypeWasNotFound);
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
        .map_err(ErrorOfPrototype::StorageError)?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfPrototype::PrototypeWasNotFound);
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
        .map_err(ErrorOfPrototype::StorageError)?;

    if exists == 0 {
        return Err(ErrorOfPrototype::ProjectWasNotFound);
    }

    Ok(())
}

fn prototype_from_row(row: RowOfPrototype) -> Result<Prototype, ErrorOfPrototype> {
    let id_of_prototype = row.id.parse::<IdOfPrototype>().map_err(|error| {
        ErrorOfPrototype::StoredDataIsInvalid(format!("invalid Prototype identifier: {error}"))
    })?;
    let id_of_project = row.id_of_project.parse::<IdOfProject>().map_err(|error| {
        ErrorOfPrototype::StoredDataIsInvalid(format!("invalid parent Project identifier: {error}"))
    })?;

    let name_of_stored_prototype = row.name;
    let source_file_name_of_stored_prototype = row.source_file_name;
    let prototype = Prototype::reconstitute(
        id_of_prototype,
        PrototypeAttributes {
            id_of_project,
            name: name_of_stored_prototype.clone(),
            notes: row.notes,
            source_file_name: source_file_name_of_stored_prototype.clone(),
            content: row.content,
        },
    )
    .map_err(|error| ErrorOfPrototype::StoredDataIsInvalid(error.to_string()))?;

    if prototype.name().as_ref() != name_of_stored_prototype {
        return Err(ErrorOfPrototype::StoredDataIsInvalid(
            "the stored Prototype name is not normalized".to_owned(),
        ));
    }

    if prototype.source_file_name().as_ref() != source_file_name_of_stored_prototype {
        return Err(ErrorOfPrototype::StoredDataIsInvalid(
            "the stored Prototype source filename is not normalized".to_owned(),
        ));
    }

    if canonical_name_key(&name_of_stored_prototype) != row.name_key {
        return Err(ErrorOfPrototype::StoredDataIsInvalid(
            "the stored Prototype name key does not match its name".to_owned(),
        ));
    }

    Ok(prototype)
}

fn summary_from_row(row: RowOfSummaryOfPrototype) -> Result<SummaryOfPrototype, ErrorOfPrototype> {
    let id = row.id.parse::<IdOfPrototype>().map_err(|error| {
        ErrorOfPrototype::StoredDataIsInvalid(format!("invalid Prototype identifier: {error}"))
    })?;
    let id_of_project = row.id_of_project.parse::<IdOfProject>().map_err(|error| {
        ErrorOfPrototype::StoredDataIsInvalid(format!("invalid parent Project identifier: {error}"))
    })?;

    let name_of_stored_prototype = row.name;
    let name = NameOfPrototype::try_new(name_of_stored_prototype.clone())
        .map_err(|error| ErrorOfPrototype::StoredDataIsInvalid(error.to_string()))?;
    let notes = NotesOfPrototype::try_new(row.notes)
        .map_err(|error| ErrorOfPrototype::StoredDataIsInvalid(error.to_string()))?;

    if name.as_ref() != name_of_stored_prototype {
        return Err(ErrorOfPrototype::StoredDataIsInvalid(
            "the stored Prototype name is not normalized".to_owned(),
        ));
    }

    if canonical_name_key(&name_of_stored_prototype) != row.name_key {
        return Err(ErrorOfPrototype::StoredDataIsInvalid(
            "the stored Prototype name key does not match its name".to_owned(),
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
    if let Some(database_error) = error.as_database_error() {
        if database_error.is_unique_violation() {
            return ErrorOfPrototype::NameIsDuplicate;
        }
        if database_error.is_foreign_key_violation() {
            return ErrorOfPrototype::ProjectWasNotFound;
        }
    }

    ErrorOfPrototype::StorageError(error)
}
