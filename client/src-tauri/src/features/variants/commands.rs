use tauri::State;

use crate::{
    app::state::StateOfApp,
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::database_changes::{EventOfSimulationDataChanged, ScopeOfSimulationDataChange},
    integrations::ludii::RuntimeOfLudii,
    shared::domain::ids::{IdOfPrototype, IdOfVariant, parse_typed_id},
};

use super::{
    dto::{
        RequestToCreateVariant, RequestToUpdateVariantActivations,
        RequestToUpdateVariantAnnotations, ResponseOfPrototypeConfiguration,
        ResponseOfVariantCreation, ResponseOfVariantCreationRequirements, ResponseOfVariantUpdate,
        VariantInPrototypeList,
    },
    errors::CommandErrorOfVariant,
    model::AnnotationsOfVariant,
    operations,
    persistence::{ChangeOfVariantActivation, ErrorOfVariantPersistence},
};

const MAXIMUM_ATTEMPTS_TO_DELETE_VARIANT: usize = 3;

#[tauri::command]
#[specta::specta]
pub async fn create_variant_in_prototype(
    state: State<'_, StateOfApp>,
    ludii_service: State<'_, RuntimeOfLudii>,
    request: RequestToCreateVariant,
) -> Result<ResponseOfVariantCreation, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    let result = operations::create_variant(
        &state.database,
        ludii_service.inner().clone(),
        id_of_prototype,
        request.option_selections,
        request.name,
        request.notes,
        request.is_active,
    )
    .await
    .map_err(CommandErrorOfVariant::from)?;
    if !result.already_existed {
        state.database_changes.publish_after_commit();
    }
    Ok(ResponseOfVariantCreation {
        variant: VariantInPrototypeList::from(&result.variant),
        already_existed: result.already_existed,
    })
}

#[tauri::command]
#[specta::specta]
pub async fn get_configuration_of_prototype(
    state: State<'_, StateOfApp>,
    id_of_prototype: String,
) -> Result<ResponseOfPrototypeConfiguration, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    operations::get_configuration_of_prototype(&state.database, id_of_prototype)
        .await
        .map(|inspection| {
            ResponseOfPrototypeConfiguration::new(id_of_prototype.to_string(), inspection)
        })
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn list_variants_in_prototype(
    state: State<'_, StateOfApp>,
    id_of_prototype: String,
) -> Result<Vec<VariantInPrototypeList>, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    operations::list_variants_of_prototype(&state.database, id_of_prototype)
        .await
        .map(|variants| variants.iter().map(VariantInPrototypeList::from).collect())
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn delete_variant_in_prototype(
    state: State<'_, StateOfApp>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    id_of_prototype: String,
    id_of_variant: String,
) -> Result<(), CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    let id_of_variant = parse_id_of_variant(&id_of_variant)?;

    for _ in 0..MAXIMUM_ATTEMPTS_TO_DELETE_VARIANT {
        coordinator
            .teardown_simulations_of_variant(id_of_variant)
            .await
            .map_err(CommandErrorOfVariant::simulation_coordinator_failure)?;

        match operations::delete_variant(&state.database, id_of_prototype, id_of_variant).await {
            Ok(()) => {
                state.database_changes.publish_after_commit();
                state.database_changes.publish_simulation_data_after_commit(
                    EventOfSimulationDataChanged::new(
                        None,
                        Some(id_of_variant.to_string()),
                        [
                            ScopeOfSimulationDataChange::Queue,
                            ScopeOfSimulationDataChange::Simulation,
                            ScopeOfSimulationDataChange::Trials,
                            ScopeOfSimulationDataChange::Summary,
                        ],
                    ),
                );
                return Ok(());
            }
            Err(ErrorOfVariantPersistence::SimulationsRequireTeardown) => continue,
            Err(error) => return Err(error.into()),
        }
    }

    Err(CommandErrorOfVariant::simulation_coordinator_failure(
        "New simulations continued to appear while the variant was being deleted.",
    ))
}

#[tauri::command]
#[specta::specta]
pub async fn get_requirements_for_variant_creation(
    state: State<'_, StateOfApp>,
    id_of_prototype: String,
) -> Result<ResponseOfVariantCreationRequirements, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    operations::get_requirements_for_variant_creation(&state.database, id_of_prototype)
        .await
        .map(|inspection| {
            ResponseOfVariantCreationRequirements::new(id_of_prototype.to_string(), inspection)
        })
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn update_activation_of_variants(
    state: State<'_, StateOfApp>,
    request: RequestToUpdateVariantActivations,
) -> Result<(), CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    let updates = request
        .updates
        .into_iter()
        .map(|update| {
            Ok(ChangeOfVariantActivation {
                id_of_variant: parse_id_of_variant(&update.id_of_variant)?,
                is_active: update.is_active,
            })
        })
        .collect::<Result<Vec<_>, CommandErrorOfVariant>>()?;

    if updates.is_empty() {
        return Ok(());
    }
    operations::update_activation_of_variants(&state.database, id_of_prototype, updates)
        .await
        .map_err(CommandErrorOfVariant::from)?;
    state.database_changes.publish_after_commit();
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn update_annotations_of_variant(
    state: State<'_, StateOfApp>,
    request: RequestToUpdateVariantAnnotations,
) -> Result<ResponseOfVariantUpdate, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    let id_of_variant = parse_id_of_variant(&request.id_of_variant)?;

    let variant = operations::update_annotations_of_variant(
        &state.database,
        id_of_prototype,
        id_of_variant,
        AnnotationsOfVariant {
            name: request.name,
            notes: request.notes,
        },
    )
    .await
    .map_err(CommandErrorOfVariant::from)?;
    state.database_changes.publish_after_commit();
    Ok(ResponseOfVariantUpdate::from(&variant))
}

fn parse_id_of_prototype(id: &str) -> Result<IdOfPrototype, CommandErrorOfVariant> {
    parse_typed_id(id, CommandErrorOfVariant::invalid_id_of_prototype)
}

fn parse_id_of_variant(id: &str) -> Result<IdOfVariant, CommandErrorOfVariant> {
    parse_typed_id(id, CommandErrorOfVariant::invalid_id_of_variant)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{RequestToUpdateVariantActivations, RequestToUpdateVariantAnnotations};

    #[test]
    fn annotation_request_accepts_an_unnamed_variant() {
        let request = serde_json::from_value::<RequestToUpdateVariantAnnotations>(json!({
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
        let request = serde_json::from_value::<RequestToUpdateVariantActivations>(json!({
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
