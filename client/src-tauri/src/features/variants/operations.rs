use sqlx::SqlitePool;

use crate::shared::domain::ids::{IdOfPrototype, IdOfVariant};

use super::{
    inspection::{InspectionOfPrototype, OptionSelection},
    materialization::ServiceForLudiiGame,
    model::{AnnotationsOfVariant, AttributesOfVariant, MetadataOfGame, Variant},
    persistence::{
        self, ChangeOfVariantActivation, ErrorOfVariantPersistence,
        SummaryOfAutomaticVariantMaterializationFromDatabase,
    },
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

pub async fn get_automatic_variant_materialization_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<SummaryOfAutomaticVariantMaterializationFromDatabase, ErrorOfVariantPersistence> {
    persistence::get_automatic_variant_materialization_of_prototype(database, id_of_prototype).await
}

/// Creates a Variant from a complete user-selected Option Item configuration.
/// Existing configurations are reused without compilation, and their Origin
/// attributions are reconciled from the immutable inspection definitions.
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
    let settings_of_options = inspection
        .settings_of_selection(&option_selections)
        .map_err(|error| ErrorOfVariantPersistence::InvalidOptionSelection(error.to_string()))?;
    let matching_origins = inspection.all_matching_origins(&option_selections);

    // Fast path: no JVM call for an equivalent stored Variant.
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

    let content_of_source = persistence::get_prototype_source(database, id_of_prototype).await?;
    let settings_for_compilation = settings_of_options.clone();
    let compilation = tauri::async_runtime::spawn_blocking(move || {
        ludii_service.compile_game(&content_of_source, &settings_for_compilation)
    })
    .await
    .map_err(|error| {
        ErrorOfVariantPersistence::CompilationFailure(format!(
            "The Ludii compilation worker did not complete: {error}"
        ))
    })?
    .map_err(ErrorOfVariantPersistence::CompilationFailure)?;

    if compilation.options_of_request != settings_of_options {
        return Err(ErrorOfVariantPersistence::CompilationFailure(
            "The Ludii service returned a result for a different requested configuration."
                .to_owned(),
        ));
    }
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

    if key_of_settings(&compilation.options_in_effect) != key_of_settings(&settings_of_options) {
        return Err(ErrorOfVariantPersistence::CompilationFailure(format!(
            "Ludii did not apply the complete requested configuration. Requested: [{}]. In effect: [{}].",
            settings_of_options.join(", "),
            compilation.options_in_effect.join(", ")
        )));
    }
    let selections_in_effect = inspection
        .selections_for_settings(&compilation.options_in_effect)
        .map_err(|error| ErrorOfVariantPersistence::CompilationFailure(error.to_string()))?;
    if canonicalize_selections(selections_in_effect)
        != canonicalize_selections(option_selections.clone())
    {
        return Err(ErrorOfVariantPersistence::CompilationFailure(
            "Ludii compiled a configuration that does not match the selected Option Items."
                .to_owned(),
        ));
    }

    let variant = Variant::build(AttributesOfVariant {
        id_of_prototype,
        name,
        notes,
        options_in_effect: compilation.options_in_effect,
        option_selections,
        origins: matching_origins,
        metadata_of_game: compilation.metadata_of_game.unwrap_or_default().into(),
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

fn key_of_settings(settings: &[String]) -> String {
    let mut canonical_settings = settings.to_vec();
    canonical_settings.sort();
    canonical_settings
        .into_iter()
        .map(|setting| format!("{}:{setting};", setting.len()))
        .collect()
}

fn canonicalize_selections(mut selections: Vec<OptionSelection>) -> Vec<OptionSelection> {
    selections.sort_by_key(|selection| {
        (
            selection.id_of_option_category.to_string(),
            selection.id_of_option_item.to_string(),
        )
    });
    selections
}

impl From<super::materialization::GameMetadata> for MetadataOfGame {
    fn from(metadata: super::materialization::GameMetadata) -> Self {
        Self {
            name: metadata.name,
            count_of_players: metadata.count_of_players,
            count_of_board_sites: metadata.count_of_board_sites,
        }
    }
}
