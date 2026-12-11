use sqlx::SqlitePool;

use crate::shared::domain::ids::{IdOfPrototype, IdOfVariant};

use super::{
    inspection::{InspectionOfPrototype, OptionSelection},
    materialization::ServiceForLudiiGame,
    model::{AnnotationsOfVariant, AttributesOfVariant, Variant},
    persistence::{self, ChangeOfVariantActivation, ErrorOfVariantPersistence},
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResultOfVariantCreation {
    pub variant: Variant,
    pub already_existed: bool,
}

pub async fn get_requirements_for_variant_creation(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<InspectionOfPrototype, ErrorOfVariantPersistence> {
    persistence::get_inspection_of_prototype(database, id_of_prototype).await
}

pub async fn get_configuration_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<InspectionOfPrototype, ErrorOfVariantPersistence> {
    persistence::get_inspection_of_prototype(database, id_of_prototype).await
}

pub async fn list_variants_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<Variant>, ErrorOfVariantPersistence> {
    persistence::list_variants_of_prototype(database, id_of_prototype).await
}

pub async fn delete_variant(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
) -> Result<(), ErrorOfVariantPersistence> {
    persistence::delete_variant(database, id_of_prototype, id_of_variant).await
}

/// Creates one complete Option–Item configuration, reusing an equivalent stored Variant.
pub async fn create_variant<S>(
    database: &SqlitePool,
    ludii_service: S,
    id_of_prototype: IdOfPrototype,
    option_selections: Vec<OptionSelection>,
    name: Option<String>,
    notes: String,
    is_active: bool,
) -> Result<ResultOfVariantCreation, ErrorOfVariantPersistence>
where
    S: ServiceForLudiiGame + Send + 'static,
{
    let inspection = persistence::get_inspection_of_prototype(database, id_of_prototype).await?;
    let existing_variants =
        persistence::list_variants_of_prototype(database, id_of_prototype).await?;
    let selections_for_ludii = inspection
        .selections_for_ludii(&option_selections)
        .map_err(|error| ErrorOfVariantPersistence::InvalidOptionSelection(error.to_string()))?;
    let matching_origins = inspection.all_matching_origins(&option_selections);

    if let Some(existing_variant) = existing_variants.into_iter().find(|variant| {
        canonicalize_selections(variant.option_selections().to_vec())
            == canonicalize_selections(option_selections.clone())
    }) {
        let (id_of_variant, already_existed) =
            persistence::insert_or_reuse_variant(database, &existing_variant, &inspection).await?;
        let variants = persistence::list_variants_of_prototype(database, id_of_prototype).await?;
        let variant = variants
            .into_iter()
            .find(|variant| variant.id() == &id_of_variant)
            .ok_or(ErrorOfVariantPersistence::VariantNotFound)?;
        return Ok(ResultOfVariantCreation {
            variant,
            already_existed,
        });
    }

    // Keep JVM work outside SQLite transactions; the immutable inspection/source snapshot
    // is sufficient to compile the requested structured configuration.
    let content_of_source = persistence::get_prototype_source(database, id_of_prototype).await?;
    let selections_for_compilation = selections_for_ludii.clone();
    let compilation = tauri::async_runtime::spawn_blocking(move || {
        ludii_service.compile_game(&content_of_source, &selections_for_compilation)
    })
    .await
    .map_err(|error| {
        ErrorOfVariantPersistence::CompilationFailure(format!(
            "The Ludii compilation worker did not complete: {error}"
        ))
    })?
    .map_err(ErrorOfVariantPersistence::CompilationFailure)?;

    if let Some(diagnostic) = compilation
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.code == "SOURCE_MATERIALIZATION_FAILED")
    {
        return Err(ErrorOfVariantPersistence::CompilationFailure(format!(
            "{}{}",
            diagnostic.message,
            diagnostic
                .details
                .as_deref()
                .map(|details| format!(" Details: {details}"))
                .unwrap_or_default()
        )));
    }
    if !compilation.success_of_compilation {
        let details = compilation
            .diagnostics
            .iter()
            .map(|diagnostic| {
                diagnostic.details.as_deref().map_or_else(
                    || diagnostic.message.clone(),
                    |details| format!("{}: {}", diagnostic.message, details),
                )
            })
            .collect::<Vec<_>>()
            .join("; ");
        return Err(ErrorOfVariantPersistence::CompilationFailure(
            if details.is_empty() {
                "Ludii could not compile the selected configuration.".to_owned()
            } else {
                details
            },
        ));
    }

    let variant = Variant::build(AttributesOfVariant {
        id_of_prototype,
        name,
        notes,
        option_selections,
        origins: matching_origins,
        is_active,
    })
    .map_err(|error| ErrorOfVariantPersistence::InvalidOptionSelection(error.to_string()))?;

    let (id_of_variant, already_existed) =
        persistence::insert_or_reuse_variant(database, &variant, &inspection).await?;
    let variants = persistence::list_variants_of_prototype(database, id_of_prototype).await?;
    let variant = variants
        .into_iter()
        .find(|variant| variant.id() == &id_of_variant)
        .ok_or(ErrorOfVariantPersistence::VariantNotFound)?;
    Ok(ResultOfVariantCreation {
        variant,
        already_existed,
    })
}

pub async fn update_activation_of_variants(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    updates: Vec<ChangeOfVariantActivation>,
) -> Result<(), ErrorOfVariantPersistence> {
    persistence::update_activations_of_variants(database, id_of_prototype, &updates).await
}

pub async fn update_annotations_of_variant(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
    annotations: AnnotationsOfVariant,
) -> Result<Variant, ErrorOfVariantPersistence> {
    persistence::update_annotations_of_variant(
        database,
        id_of_prototype,
        id_of_variant,
        annotations,
    )
    .await?;
    let variants = persistence::list_variants_of_prototype(database, id_of_prototype).await?;
    variants
        .into_iter()
        .find(|variant| variant.id() == &id_of_variant)
        .ok_or(ErrorOfVariantPersistence::VariantNotFound)
}

fn canonicalize_selections(mut selections: Vec<OptionSelection>) -> Vec<OptionSelection> {
    selections.sort_by_key(|selection| {
        (
            selection.id_of_option.to_string(),
            selection.id_of_option_item.to_string(),
        )
    });
    selections
}
