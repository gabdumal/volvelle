use sqlx::SqlitePool;

use crate::shared::domain::ids::{IdOfPrototype, IdOfVariant};

use super::{
    model::{Variant, VariantAnnotations},
    persistence::{
        self, ErrorOfVariantPersistence, StoredVariantCatalogue, VariantActivationChange,
    },
};

pub async fn get_catalogue_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<StoredVariantCatalogue, ErrorOfVariantPersistence> {
    persistence::get_catalogue_of_prototype(database, id_of_prototype).await
}

pub async fn update_activation_of_variants(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    updates: Vec<VariantActivationChange>,
) -> Result<StoredVariantCatalogue, ErrorOfVariantPersistence> {
    persistence::update_variant_activations(database, id_of_prototype, &updates).await?;
    persistence::get_catalogue_of_prototype(database, id_of_prototype).await
}

pub async fn update_variant_annotations(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
    annotations: VariantAnnotations,
) -> Result<Variant, ErrorOfVariantPersistence> {
    persistence::update_variant_annotations(database, id_of_prototype, id_of_variant, annotations)
        .await?;

    let catalogue = persistence::get_catalogue_of_prototype(database, id_of_prototype).await?;
    catalogue
        .variants
        .into_iter()
        .find(|variant| variant.id() == &id_of_variant)
        .ok_or(ErrorOfVariantPersistence::VariantWasNotFound)
}
