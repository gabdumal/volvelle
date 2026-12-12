use sqlx::{FromRow, SqlitePool};

use crate::shared::domain::{canonical_name::key_of_canonical_name, ids::IdOfProject};

use super::{
    errors::ErrorOfProject,
    model::{AttributesOfProject, Project},
};

#[derive(Debug, FromRow)]
struct RowOfProject {
    id: String,
    name: String,
    key_of_name: String,
    notes: String,
}

pub async fn insert_project(
    database: &SqlitePool,
    project: &Project,
) -> Result<(), ErrorOfProject> {
    sqlx::query("INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, ?, ?, ?)")
        .bind(project.id().to_string())
        .bind(project.name().as_ref())
        .bind(key_of_canonical_name(project.name().as_ref()))
        .bind(project.notes().as_ref())
        .execute(database)
        .await
        .map_err(map_write_error)?;

    Ok(())
}

pub async fn get_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Project, ErrorOfProject> {
    let row = sqlx::query_as::<_, RowOfProject>(
        "SELECT id, name, key_of_name, notes FROM projects WHERE id = ?",
    )
    .bind(id_of_project.to_string())
    .fetch_optional(database)
    .await
    .map_err(ErrorOfProject::StorageFailure)?
    .ok_or(ErrorOfProject::ProjectNotFound)?;

    build_project_from_row(row)
}

pub async fn list_projects(database: &SqlitePool) -> Result<Vec<Project>, ErrorOfProject> {
    let rows = sqlx::query_as::<_, RowOfProject>(
        "SELECT id, name, key_of_name, notes FROM projects ORDER BY key_of_name, id",
    )
    .fetch_all(database)
    .await
    .map_err(ErrorOfProject::StorageFailure)?;

    rows.into_iter().map(build_project_from_row).collect()
}

pub async fn update_project(
    database: &SqlitePool,
    project: &Project,
) -> Result<(), ErrorOfProject> {
    let result =
        sqlx::query("UPDATE projects SET name = ?, key_of_name = ?, notes = ? WHERE id = ?")
            .bind(project.name().as_ref())
            .bind(key_of_canonical_name(project.name().as_ref()))
            .bind(project.notes().as_ref())
            .bind(project.id().to_string())
            .execute(database)
            .await
            .map_err(map_write_error)?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfProject::ProjectNotFound);
    }

    Ok(())
}

pub async fn delete_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<(), ErrorOfProject> {
    let mut transaction = database
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(ErrorOfProject::StorageFailure)?;

    let project_exists =
        sqlx::query_scalar::<_, i64>("SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?)")
            .bind(id_of_project.to_string())
            .fetch_one(&mut *transaction)
            .await
            .map_err(ErrorOfProject::StorageFailure)?;

    if project_exists == 0 {
        return Err(ErrorOfProject::ProjectNotFound);
    }

    // The command first asks the coordinator to tear down every nested simulation.
    // Recheck under the write lock so a concurrent creation cannot leave an active
    // or paused simulation behind and cause a partial cascade.
    let has_non_terminal_simulations = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS( \
            SELECT 1 \
            FROM simulations \
            INNER JOIN variants_of_prototype ON variants_of_prototype.id = simulations.id_of_variant \
            INNER JOIN prototypes ON prototypes.id = variants_of_prototype.id_of_prototype \
            WHERE prototypes.id_of_project = ? \
              AND simulations.status NOT IN ('completed', 'cancelled', 'failed') \
        )",
    )
    .bind(id_of_project.to_string())
    .fetch_one(&mut *transaction)
    .await
    .map_err(ErrorOfProject::StorageFailure)?;

    if has_non_terminal_simulations != 0 {
        return Err(ErrorOfProject::SimulationsRequireTeardown);
    }

    // Simulations deliberately reference variants with ON DELETE RESTRICT.
    // Remove terminal simulation history explicitly first; each simulation's
    // trial history is then deleted by its own ON DELETE CASCADE relationship.
    sqlx::query(
        "DELETE FROM simulations \
         WHERE id_of_variant IN ( \
            SELECT variants_of_prototype.id \
            FROM variants_of_prototype \
            INNER JOIN prototypes ON prototypes.id = variants_of_prototype.id_of_prototype \
            WHERE prototypes.id_of_project = ? \
         )",
    )
    .bind(id_of_project.to_string())
    .execute(&mut *transaction)
    .await
    .map_err(ErrorOfProject::StorageFailure)?;

    let result = sqlx::query("DELETE FROM projects WHERE id = ?")
        .bind(id_of_project.to_string())
        .execute(&mut *transaction)
        .await
        .map_err(ErrorOfProject::StorageFailure)?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfProject::ProjectNotFound);
    }

    transaction
        .commit()
        .await
        .map_err(ErrorOfProject::StorageFailure)?;

    Ok(())
}

fn build_project_from_row(row: RowOfProject) -> Result<Project, ErrorOfProject> {
    let id_of_project = row.id.parse::<IdOfProject>().map_err(|error| {
        ErrorOfProject::InvalidStoredData(format!("invalid project identifier: {error}"))
    })?;

    let name_of_stored_project = row.name;
    let project = Project::reconstitute(
        id_of_project,
        AttributesOfProject {
            name: name_of_stored_project.clone(),
            notes: row.notes,
        },
    )
    .map_err(|error| ErrorOfProject::InvalidStoredData(error.to_string()))?;

    if project.name().as_ref() != name_of_stored_project {
        return Err(ErrorOfProject::InvalidStoredData(
            "the stored project name is not normalized".to_owned(),
        ));
    }

    if key_of_canonical_name(&name_of_stored_project) != row.key_of_name {
        return Err(ErrorOfProject::InvalidStoredData(
            "the stored project name key does not match its name".to_owned(),
        ));
    }

    Ok(project)
}

fn map_write_error(error: sqlx::Error) -> ErrorOfProject {
    // A primary-key collision is a storage error, not a duplicate project name.
    const UNIQUE_CONSTRAINT_OF_PROJECT_NAME: &str =
        "UNIQUE constraint failed: projects.key_of_name";

    let is_duplicate_name = error.as_database_error().is_some_and(|database_error| {
        database_error.is_unique_violation()
            && database_error.message() == UNIQUE_CONSTRAINT_OF_PROJECT_NAME
    });

    if is_duplicate_name {
        ErrorOfProject::DuplicateName
    } else {
        ErrorOfProject::StorageFailure(error)
    }
}

#[cfg(test)]
mod tests;
