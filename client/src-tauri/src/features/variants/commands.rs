use tauri::State;

use crate::{
    app::state::AppState,
    shared::domain::ids::{IdOfPrototype, IdOfVariant},
};

use super::{
    dto::{
        DtoOfVariant, DtoOfVariantCatalogue, UpdateRequestOfVariantActivation,
        UpdateRequestOfVariantAnnotations,
    },
    errors::CommandErrorOfVariant,
    model::VariantAnnotations,
    operations,
    persistence::VariantActivationChange,
};

#[tauri::command]
#[specta::specta]
pub async fn variants_get_catalogue(
    state: State<'_, AppState>,
    id_of_prototype: String,
) -> Result<DtoOfVariantCatalogue, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    operations::get_catalogue_of_prototype(&state.database, id_of_prototype)
        .await
        .map(DtoOfVariantCatalogue::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn variants_update_activation(
    state: State<'_, AppState>,
    request: UpdateRequestOfVariantActivation,
) -> Result<DtoOfVariantCatalogue, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    let updates = request
        .updates
        .into_iter()
        .map(|update| {
            Ok(VariantActivationChange {
                id_of_variant: parse_id_of_variant(&update.id_of_variant)?,
                is_active: update.is_active,
            })
        })
        .collect::<Result<Vec<_>, CommandErrorOfVariant>>()?;

    operations::update_activation_of_variants(&state.database, id_of_prototype, updates)
        .await
        .map(DtoOfVariantCatalogue::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn variants_update_annotations(
    state: State<'_, AppState>,
    request: UpdateRequestOfVariantAnnotations,
) -> Result<DtoOfVariant, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    let id_of_variant = parse_id_of_variant(&request.id_of_variant)?;

    operations::update_variant_annotations(
        &state.database,
        id_of_prototype,
        id_of_variant,
        VariantAnnotations {
            name: request.name,
            notes: request.notes,
        },
    )
    .await
    .map(|variant| DtoOfVariant::from(&variant))
    .map_err(Into::into)
}

fn parse_id_of_prototype(id: &str) -> Result<IdOfPrototype, CommandErrorOfVariant> {
    id.parse::<IdOfPrototype>()
        .map_err(|_| CommandErrorOfVariant::prototype_id_is_invalid())
}

fn parse_id_of_variant(id: &str) -> Result<IdOfVariant, CommandErrorOfVariant> {
    id.parse::<IdOfVariant>()
        .map_err(|_| CommandErrorOfVariant::variant_id_is_invalid())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{UpdateRequestOfVariantActivation, UpdateRequestOfVariantAnnotations};

    #[test]
    fn annotation_request_accepts_an_unnamed_variant() {
        let request = serde_json::from_value::<UpdateRequestOfVariantAnnotations>(json!({
            "idOfPrototype": "00000000-0000-4000-8000-000000000001",
            "idOfVariant": "00000000-0000-4000-8000-000000000002",
            "name": null,
            "notes": "Designer notes"
        }))
        .unwrap();

        assert_eq!(request.name, None);
        assert_eq!(request.notes, "Designer notes");
    }

    #[test]
    fn activation_request_preserves_a_batch_of_staged_changes() {
        let request = serde_json::from_value::<UpdateRequestOfVariantActivation>(json!({
            "idOfPrototype": "00000000-0000-4000-8000-000000000001",
            "updates": [
                { "idOfVariant": "00000000-0000-4000-8000-000000000002", "isActive": true },
                { "idOfVariant": "00000000-0000-4000-8000-000000000003", "isActive": false }
            ]
        }))
        .unwrap();

        assert_eq!(request.updates.len(), 2);
        assert!(request.updates[0].is_active);
        assert!(!request.updates[1].is_active);
    }
}
