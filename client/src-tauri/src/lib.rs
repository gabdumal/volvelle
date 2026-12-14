pub mod app;
pub mod features;
pub mod infrastructure;
pub mod integrations;
pub mod shared;

pub use app::setup::export_typescript_bindings;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    app::setup::run();
}

#[cfg(test)]
mod binding_tests {
    use std::fs;

    use super::app::setup::export_feature_bindings;

    #[test]
    fn exports_feature_commands_rules_names_and_error_constants_into_separate_files() {
        let directory = tempfile::tempdir().unwrap();
        export_feature_bindings(directory.path());

        for path in [
            "projects/commands.ts",
            "projects/rules.ts",
            "projects/names.ts",
            "projects/errors.ts",
            "prototypes/commands.ts",
            "prototypes/rules.ts",
            "prototypes/names.ts",
            "prototypes/errors.ts",
            "variants/commands.ts",
            "variants/rules.ts",
            "variants/names.ts",
            "variants/errors.ts",
            "simulations/commands.ts",
            "simulations/rules.ts",
            "simulations/names.ts",
            "simulations/errors.ts",
            "machine/commands.ts",
            "machine/errors.ts",
        ] {
            assert!(
                directory.path().join(path).is_file(),
                "missing generated binding file {path}"
            );
        }

        let project_commands =
            fs::read_to_string(directory.path().join("projects/commands.ts")).unwrap();
        for command in [
            "createProject",
            "getProject",
            "listProjects",
            "updateProject",
            "deleteProject",
        ] {
            assert!(
                project_commands.contains(command),
                "missing generated command {command}"
            );
        }

        assert!(project_commands.contains("ResponseOfProjectDetails"));
        assert!(project_commands.contains("ProjectInListOfProjects"));
        assert!(
            !project_commands.contains("ProjectListItem"),
            "legacy project-list contract name must not be exported"
        );
        let project_in_list = project_commands
            .split("export type ProjectInListOfProjects = {")
            .nth(1)
            .and_then(|response| response.split("};").next())
            .expect("missing project-in-list response shape");
        for field in ["id: string", "name: string", "notes: string"] {
            assert!(
                project_in_list.contains(field),
                "missing project-in-list field {field}"
            );
        }
        assert!(project_commands.contains("RequestToCreateProject"));
        assert!(project_commands.contains("RequestToUpdateProject"));

        let prototype_commands =
            fs::read_to_string(directory.path().join("prototypes/commands.ts")).unwrap();
        for command in [
            "createPrototypeInProject",
            "getPrototypeInProject",
            "listPrototypesInProject",
            "updatePrototypeInProject",
            "deletePrototypeInProject",
        ] {
            assert!(
                prototype_commands.contains(command),
                "missing generated command {command}"
            );
        }
        for obsolete_command in [
            "createPrototypeForProject",
            "getPrototypeOfProject",
            "listPrototypesOfProject",
            "updatePrototypeOfProject",
            "deletePrototypeOfProject",
        ] {
            assert!(
                !prototype_commands.contains(obsolete_command),
                "obsolete generated command {obsolete_command} must not remain"
            );
        }

        assert!(prototype_commands.contains("ResponseOfPrototypeCreation"));
        assert!(prototype_commands.contains("ResponseOfPrototypeDetails"));
        assert!(prototype_commands.contains("PrototypeInProjectList"));
        assert!(prototype_commands.contains("RequestToCreatePrototype"));
        assert!(prototype_commands.contains("RequestToUpdatePrototype"));
        assert!(prototype_commands.contains("nameOfSourceFile"));

        let variant_commands =
            fs::read_to_string(directory.path().join("variants/commands.ts")).unwrap();
        for command in [
            "createVariantInPrototype",
            "getConfigurationOfPrototype",
            "listVariantsInPrototype",
            "getRequirementsForVariantCreation",
            "updateActivationOfVariants",
            "updateAnnotationsOfVariant",
        ] {
            assert!(
                variant_commands.contains(command),
                "missing generated command {command}"
            );
        }
        for obsolete_command in ["createVariant: (", "listVariantsOfPrototype: ("] {
            assert!(
                !variant_commands.contains(obsolete_command),
                "obsolete generated command {obsolete_command} must not remain"
            );
        }
        let prototype_configuration = variant_commands
            .split("export type ResponseOfPrototypeConfiguration_Serialize = {")
            .nth(1)
            .and_then(|response| response.split("};").next())
            .expect("missing prototype configuration response shape");
        assert!(prototype_configuration.contains("options: OptionOfPrototype_Serialize[]"));
        assert!(
            prototype_configuration.contains("originDefinitions: OriginDefinitionOfPrototype[]")
        );

        let creation_requirements = variant_commands
            .split("export type ResponseOfVariantCreationRequirements_Serialize = {")
            .nth(1)
            .and_then(|response| response.split("};").next())
            .expect("missing variant creation requirements response shape");
        assert!(creation_requirements.contains("options: OptionOfPrototype_Serialize[]"));
        assert!(!creation_requirements.contains("originDefinitions"));

        assert!(variant_commands.contains("ResponseOfPrototypeConfiguration"));
        assert!(variant_commands.contains("ResponseOfVariantCreationRequirements"));
        assert!(variant_commands.contains("ResponseOfVariantCreation"));
        assert!(variant_commands.contains("RequestToCreateVariant"));
        assert!(variant_commands.contains("RequestToUpdateVariantAnnotations"));
        assert!(variant_commands.contains("RequestToUpdateVariantActivations"));
        assert!(variant_commands.contains("VariantActivationUpdate"));
        assert!(variant_commands.contains("VariantInPrototypeList"));
        assert!(variant_commands.contains("ResponseOfVariantUpdate"));
        assert!(variant_commands.contains("OptionSelection"));
        assert!(variant_commands.contains("ItemOfOption"));
        assert!(variant_commands.contains("OptionOfPrototype"));
        assert!(variant_commands.contains("OptionDefinitionOfOrigin"));
        assert!(
            !variant_commands.contains("DtoOfOptionArgument"),
            "Kotlin transport arguments must not leak into the generated domain contract"
        );
        assert!(variant_commands.contains("defaultOriginDefinition"));
        assert!(!variant_commands.contains("metadataOfGame"));
        assert!(!variant_commands.contains("optionsInEffect"));
        assert!(!variant_commands.contains("categoriesOfOptions"));
        assert!(!variant_commands.contains("idOfOptionCategory"));
        assert!(variant_commands.contains("optionSelections"));
        assert!(variant_commands.contains("idOfOriginDefinition: string"));
        assert!(variant_commands.contains("displayName: string"));
        assert!(variant_commands.contains("declarationOrder: number"));
        let variant_errors =
            fs::read_to_string(directory.path().join("variants/errors.ts")).unwrap();
        assert!(!variant_errors.contains("inspectionOfPrototypeNotFound"));
        assert!(variant_errors.contains("invalidOptionConfiguration"));
        assert!(variant_errors.contains("compilationFailed"));

        let simulation_commands =
            fs::read_to_string(directory.path().join("simulations/commands.ts")).unwrap();
        for command in [
            "listLudiiAgentsForVariant",
            "inspectLudiiAgentsForVariant",
            "createSimulation",
            "getSimulation",
            "listSimulationsOfVariant",
            "getSimulationQueueStatus",
            "listTrialsOfSimulation",
            "getSimulationSummary",
            "pauseSimulation",
            "resumeSimulation",
            "cancelSimulation",
        ] {
            assert!(
                simulation_commands.contains(command),
                "missing generated simulation command {command}"
            );
        }
        assert!(simulation_commands.contains("RequestToUpdateSimulationAnnotations"));
        assert!(simulation_commands.contains("ResponseOfSimulationQueueStatus"));
        assert!(simulation_commands.contains("countOfLeasedTrialSlots"));
        assert!(simulation_commands.contains("trialSlotCapacity"));
        assert!(
            !simulation_commands.contains("countOfLeasedWorkers")
                && !simulation_commands.contains("workerPoolCapacity"),
            "obsolete process-pool capacity fields must not be generated"
        );
        assert!(
            !simulation_commands.contains("parametersJson"),
            "unsupported agent-parameter scaffolding must not be generated"
        );
        assert!(simulation_commands.contains("ResponseOfSimulationDetails"));
        let simulation_details = simulation_commands
            .split("export type ResponseOfSimulationDetails_Serialize = {")
            .nth(1)
            .and_then(|response| response.split("};").next())
            .expect("missing simulation-details response shape");
        for field in [
            "idOfProject: string",
            "idOfPrototype: string",
            "idOfVariant: string",
        ] {
            assert!(
                simulation_details.contains(field),
                "missing simulation-details route field {field}"
            );
        }
        assert!(simulation_commands.contains("ResponseOfSimulationCreation"));
        assert!(simulation_commands.contains("ResponseOfSimulationUpdate"));
        assert!(simulation_commands.contains("ResponseOfSimulationLifecycle"));
        assert!(simulation_commands.contains("SimulationInVariantList"));
        assert!(simulation_commands.contains("SimulationInQueue"));
        assert!(simulation_commands.contains("export type StatusOfSimulation ="));
        for status in [
            r#""queued""#,
            r#""running""#,
            r#""pausing""#,
            r#""paused""#,
            r#""completed""#,
            r#""cancelled""#,
            r#""failed""#,
        ] {
            assert!(
                simulation_commands.contains(status),
                "missing generated simulation status {status}"
            );
        }
        assert!(!simulation_commands.contains("stopSimulation"));
        assert!(!simulation_commands.contains("stopping"));
        assert!(!simulation_commands.contains("stopped"));
        assert!(!simulation_commands.contains("cancelling"));
        assert!(simulation_commands.contains("status: StatusOfSimulation"));
        assert!(simulation_commands.contains("TrialInSimulationList"));
        assert!(simulation_commands.contains("ResponseOfSimulationSummary"));
        assert!(simulation_commands.contains("LudiiAgentsForGame"));
        let creation_requirements = simulation_commands
            .split("export type LudiiAgentsForGame = {")
            .nth(1)
            .and_then(|response| response.split("};").next())
            .expect("missing minimal Ludii agent discovery projection");
        let fields_of_creation_requirements = creation_requirements
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .collect::<Vec<_>>();
        assert_eq!(
            fields_of_creation_requirements,
            vec!["countOfPlayers: number,", "registeredAgentNames: string[],"]
        );
        assert!(simulation_commands.contains("LudiiRegisteredAgent"));
        assert!(
            !simulation_commands.contains("DtoOfLudiiAgentsForGame")
                && !simulation_commands.contains("DtoOfLudiiRegisteredAgent"),
            "transport DTO prefixes must not appear in the generated public contract"
        );

        let machine_commands =
            fs::read_to_string(directory.path().join("machine/commands.ts")).unwrap();
        assert!(machine_commands.contains("getMachineSettings"));
        assert!(machine_commands.contains("updateTrialSlotPreference"));
        assert!(machine_commands.contains("ResponseOfMachineSettings"));
        assert!(machine_commands.contains("RequestToUpdateTrialSlotPreference"));
        assert!(machine_commands.contains("PreferenceOfTrialSlots"));
        assert!(machine_commands.contains("activeTrialSlotCapacity"));
        assert!(machine_commands.contains("trialSlotCapacityAfterRestart"));
        for obsolete_name in [
            "updateSimulationWorkerPreference",
            "RequestToUpdateSimulationWorkerPreference",
            "PreferenceOfSimulationWorkers",
            "activeWorkerCapacity",
            "workerCapacityAfterRestart",
        ] {
            assert!(
                !machine_commands.contains(obsolete_name),
                "obsolete machine contract name {obsolete_name} must not be generated"
            );
        }
        let machine_errors =
            fs::read_to_string(directory.path().join("machine/errors.ts")).unwrap();
        assert!(machine_errors.contains("ERROR_CODES_OF_MACHINE_SETTINGS"));
        assert!(machine_errors.contains("invalidTrialSlotPreference"));

        let project_rules = fs::read_to_string(directory.path().join("projects/rules.ts")).unwrap();
        let prototype_rules =
            fs::read_to_string(directory.path().join("prototypes/rules.ts")).unwrap();
        assert!(project_rules.contains("RULES_OF_PROJECT"));
        assert!(prototype_rules.contains("RULES_OF_PROTOTYPE"));
        assert!(project_rules.contains("\"maxGraphemes\":40"));
        assert!(prototype_rules.contains("\"maxGraphemes\":40"));
        assert!(prototype_rules.contains("\"maxGraphemes\":200"));

        let project_names = fs::read_to_string(directory.path().join("projects/names.ts")).unwrap();
        let prototype_names =
            fs::read_to_string(directory.path().join("prototypes/names.ts")).unwrap();
        assert!(project_names.contains("NAMES_OF_PROJECT"));
        assert!(project_names.contains("singular"));
        assert!(project_names.contains("plural"));
        assert!(project_names.contains("indefiniteArticle"));
        assert!(prototype_names.contains("NAMES_OF_PROTOTYPE"));
        assert!(prototype_names.contains("singular"));
        assert!(prototype_names.contains("plural"));
        assert!(prototype_names.contains("indefiniteArticle"));

        let project_errors =
            fs::read_to_string(directory.path().join("projects/errors.ts")).unwrap();
        let prototype_errors =
            fs::read_to_string(directory.path().join("prototypes/errors.ts")).unwrap();
        assert!(project_errors.contains("ERROR_CODES_OF_PROJECT"));
        assert!(prototype_errors.contains("ERROR_CODES_OF_PROTOTYPE"));
        assert!(project_errors.contains("as const"));
        assert!(prototype_errors.contains("as const"));
        assert!(project_errors.contains("nameIsRequired"));
        assert!(prototype_errors.contains("nameIsDuplicate"));
        assert!(prototype_errors.contains("requiredNameOfSourceFile"));
        assert!(prototype_errors.contains("nameOfSourceFileTooLong"));
        assert!(prototype_errors.contains("generationFailureOfAutomaticVariantMaterialization"));

        let all_generated_types = walkdir_contents(directory.path());
        assert!(all_generated_types.contains("ProjectInListOfProjects"));
        assert!(
            !all_generated_types.contains("ProjectListItem"),
            "legacy project-list contract name must not be generated"
        );
        assert!(all_generated_types.contains("PrototypeInProjectList"));
        assert!(all_generated_types.contains("NAME_IS_REQUIRED"));
        assert!(all_generated_types.contains("NAME_IS_TOO_LONG"));
        assert!(all_generated_types.contains("NAME_IS_DUPLICATE"));
        assert!(all_generated_types.contains("STORAGE_ERROR"));

        assert!(
            fs::read_to_string(directory.path().join("simulations/rules.ts"))
                .unwrap()
                .contains("RULES_OF_SIMULATION")
        );
        assert!(
            fs::read_to_string(directory.path().join("simulations/names.ts"))
                .unwrap()
                .contains("NAMES_OF_SIMULATION")
        );
        assert!(
            fs::read_to_string(directory.path().join("simulations/errors.ts"))
                .unwrap()
                .contains("ERROR_CODES_OF_SIMULATION")
        );

        for feature in ["projects", "prototypes", "variants", "simulations"] {
            for expected_file in ["commands.ts", "rules.ts", "names.ts", "errors.ts"] {
                assert!(
                    directory.path().join(feature).join(expected_file).is_file(),
                    "missing {feature}/{expected_file}"
                );
            }
        }

        assert!(
            !contains_file_named(directory.path(), "index.ts"),
            "generated bindings should not leave index.ts entry files"
        );
    }

    fn walkdir_contents(directory: &std::path::Path) -> String {
        let mut contents = String::new();
        for entry in fs::read_dir(directory).unwrap().filter_map(Result::ok) {
            let path = entry.path();
            if path.is_dir() {
                contents.push_str(&walkdir_contents(&path));
            } else if path.extension().is_some_and(|extension| extension == "ts") {
                contents.push_str(&fs::read_to_string(path).unwrap());
            }
        }
        contents
    }

    fn contains_file_named(directory: &std::path::Path, name: &str) -> bool {
        fs::read_dir(directory)
            .unwrap()
            .filter_map(Result::ok)
            .any(|entry| {
                let path = entry.path();
                if path.is_dir() {
                    contains_file_named(&path, name)
                } else {
                    path.file_name().is_some_and(|file_name| file_name == name)
                }
            })
    }
}
