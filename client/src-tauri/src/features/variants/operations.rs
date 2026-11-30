use sqlx::SqlitePool;

use crate::shared::domain::ids::{IdOfPrototype, IdOfVariant};

use super::{
    model::{AnnotationsOfVariant, Variant},
    persistence::{
        self, CatalogueFromStorage, ChangeOfActivationOfVariant, ErrorOfVariantPersistence,
    },
};

pub async fn get_catalogue_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<CatalogueFromStorage, ErrorOfVariantPersistence> {
    persistence::get_catalogue_of_prototype(database, id_of_prototype).await
}

pub async fn update_activation_of_variants(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    updates: Vec<ChangeOfActivationOfVariant>,
) -> Result<CatalogueFromStorage, ErrorOfVariantPersistence> {
    persistence::update_activations_of_variants(database, id_of_prototype, &updates).await?;
    persistence::get_catalogue_of_prototype(database, id_of_prototype).await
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

    let catalogue = persistence::get_catalogue_of_prototype(database, id_of_prototype).await?;
    catalogue
        .variants
        .into_iter()
        .find(|variant| variant.id() == &id_of_variant)
        .ok_or(ErrorOfVariantPersistence::VariantNotFound)
}
