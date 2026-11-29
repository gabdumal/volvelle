use sqlx::{FromRow, SqlitePool};

use crate::shared::domain::{canonical_name::canonical_name_key, ids::IdOfProject};

use super::{
    errors::ErrorOfProject,
    model::{Project, ProjectAttributes},
};

#[derive(Debug, FromRow)]
struct RowOfProject {
    id: String,
    name: String,
    name_key: String,
    notes: String,
}

pub async fn insert_project(
    database: &SqlitePool,
    project: &Project,
) -> Result<(), ErrorOfProject> {
    sqlx::query("INSERT INTO projects (id, name, name_key, notes) VALUES (?, ?, ?, ?)")
        .bind(project.id().to_string())
        .bind(project.name().as_ref())
        .bind(canonical_name_key(project.name().as_ref()))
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
        "SELECT id, name, name_key, notes FROM projects WHERE id = ?",
    )
    .bind(id_of_project.to_string())
    .fetch_optional(database)
    .await
    .map_err(ErrorOfProject::StorageError)?
    .ok_or(ErrorOfProject::ProjectWasNotFound)?;

    project_from_row(row)
}

pub async fn list_projects(database: &SqlitePool) -> Result<Vec<Project>, ErrorOfProject> {
    let rows = sqlx::query_as::<_, RowOfProject>(
        "SELECT id, name, name_key, notes FROM projects ORDER BY name_key, id",
    )
    .fetch_all(database)
    .await
    .map_err(ErrorOfProject::StorageError)?;

    rows.into_iter().map(project_from_row).collect()
}

pub async fn update_project(
    database: &SqlitePool,
    project: &Project,
) -> Result<(), ErrorOfProject> {
    let result = sqlx::query("UPDATE projects SET name = ?, name_key = ?, notes = ? WHERE id = ?")
        .bind(project.name().as_ref())
        .bind(canonical_name_key(project.name().as_ref()))
        .bind(project.notes().as_ref())
        .bind(project.id().to_string())
        .execute(database)
        .await
        .map_err(map_write_error)?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfProject::ProjectWasNotFound);
    }

    Ok(())
}

pub async fn delete_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<(), ErrorOfProject> {
    let result = sqlx::query("DELETE FROM projects WHERE id = ?")
        .bind(id_of_project.to_string())
        .execute(database)
        .await
        .map_err(ErrorOfProject::StorageError)?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfProject::ProjectWasNotFound);
    }

    Ok(())
}

fn project_from_row(row: RowOfProject) -> Result<Project, ErrorOfProject> {
    let id_of_project = row.id.parse::<IdOfProject>().map_err(|error| {
        ErrorOfProject::StoredDataIsInvalid(format!("invalid Project identifier: {error}"))
    })?;

    let name_of_stored_project = row.name;
    let project = Project::reconstitute(
        id_of_project,
        ProjectAttributes {
            name: name_of_stored_project.clone(),
            notes: row.notes,
        },
    )
    .map_err(|error| ErrorOfProject::StoredDataIsInvalid(error.to_string()))?;

    if project.name().as_ref() != name_of_stored_project {
        return Err(ErrorOfProject::StoredDataIsInvalid(
            "the stored Project name is not normalized".to_owned(),
        ));
    }

    if canonical_name_key(&name_of_stored_project) != row.name_key {
        return Err(ErrorOfProject::StoredDataIsInvalid(
            "the stored Project name key does not match its name".to_owned(),
        ));
    }

    Ok(project)
}

fn map_write_error(error: sqlx::Error) -> ErrorOfProject {
    if error
        .as_database_error()
        .is_some_and(|database_error| database_error.is_unique_violation())
    {
        ErrorOfProject::NameIsDuplicate
    } else {
        ErrorOfProject::StorageError(error)
    }
}
