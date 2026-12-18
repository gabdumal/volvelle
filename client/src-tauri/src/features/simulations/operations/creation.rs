use sqlx::SqlitePool;

use crate::{
    features::simulations::{
        model::{AssignmentOfAgentToPlayer, AttributesOfSimulation, Simulation, SnapshotOfVariant},
        persistence,
    },
    shared::domain::ids::IdOfSimulation,
};

use super::{
    AssessmentOfExecutionEnvironment, ErrorOfSimulationOperation, RequestToCreateSimulation,
};

pub async fn update_annotations_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    name: String,
    notes: String,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let mut simulation = persistence::get_simulation(database, id_of_simulation).await?;
    simulation
        .update_annotations(name, notes)
        .map_err(ErrorOfSimulationOperation::InvalidAnnotations)?;
    persistence::update_annotations_of_simulation(database, &simulation).await?;

    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}

pub async fn delete_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<(), ErrorOfSimulationOperation> {
    persistence::delete_simulation(database, id_of_simulation).await?;
    Ok(())
}

pub async fn create_simulation(
    database: &SqlitePool,
    request: RequestToCreateSimulation,
    assessment: AssessmentOfExecutionEnvironment,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let stored_variant = persistence::get_variant_snapshot(database, request.id_of_variant).await?;
    create_simulation_from_snapshot(database, request, assessment, stored_variant).await
}

/// Creates the frozen execution snapshot from workspace data, then commits only
/// execution-owned rows to the Simulation database. The two operations are
/// intentionally not a distributed transaction: a failed execution commit is
/// reported and never exposed as a partially-created Simulation.
pub async fn create_simulation_in_workspace(
    workspace_database: &SqlitePool,
    execution_database: &SqlitePool,
    request: RequestToCreateSimulation,
    assessment: AssessmentOfExecutionEnvironment,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let stored_variant =
        persistence::get_variant_snapshot(workspace_database, request.id_of_variant).await?;
    create_simulation_from_snapshot(execution_database, request, assessment, stored_variant).await
}

async fn create_simulation_from_snapshot(
    execution_database: &SqlitePool,
    request: RequestToCreateSimulation,
    assessment: AssessmentOfExecutionEnvironment,
    stored_variant: persistence::SnapshotOfVariantFromDatabase,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let assignments = request
        .assignments
        .into_iter()
        .map(|assignment| {
            let assessment_of_randomness = assessment
                .assessments_of_agents
                .get(&assignment.registered_agent_name)
                .cloned()
                .ok_or_else(|| {
                    ErrorOfSimulationOperation::AgentNotCompatible(
                        assignment.registered_agent_name.clone(),
                    )
                })?;
            let defaults_of_agent = assessment
                .defaults_of_agents
                .get(&assignment.registered_agent_name)
                .cloned()
                .ok_or_else(|| {
                    ErrorOfSimulationOperation::AgentNotCompatible(
                        assignment.registered_agent_name.clone(),
                    )
                })?;
            Ok(AssignmentOfAgentToPlayer {
                number_of_player: assignment.number_of_player,
                slot_of_agent: assignment.number_of_player,
                registered_agent_name: assignment.registered_agent_name,
                configuration: assignment.configuration,
                defaults_of_agent,
                assessment_of_randomness,
            })
        })
        .collect::<Result<Vec<_>, ErrorOfSimulationOperation>>()?;

    let simulation = Simulation::build(AttributesOfSimulation {
        name: request.name,
        notes: request.notes,
        variant: SnapshotOfVariant {
            id: stored_variant.id,
            content_of_source: stored_variant.content_of_source,
            fingerprint_of_source_content: stored_variant.fingerprint_of_source_content,
            fingerprint: stored_variant.fingerprint,
            selections: stored_variant.selections,
        },
        count_of_trials_requested: request.count_of_trials_requested,
        max_turns_per_player: request.max_turns_per_player,
        assignments,
        assessment_of_game_randomness: assessment.assessment_of_game_randomness,
        version_of_ludii: assessment.version_of_ludii,
        version_of_java: assessment.version_of_java,
    })?;

    let id_of_simulation = *simulation.id();
    persistence::insert_simulation(execution_database, &simulation).await?;
    Ok(persistence::get_simulation(execution_database, id_of_simulation).await?)
}
