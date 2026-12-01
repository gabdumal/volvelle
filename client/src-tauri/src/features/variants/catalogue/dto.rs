use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Rust representation of Kotlin's `RequestToInspectGame`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestToInspectGame {
    pub content_of_source: Option<String>,
}

/// Rust representation of Kotlin's `RequestToCompileGame`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestToCompileGame {
    pub content_of_source: Option<String>,
    pub settings_of_options: Option<Vec<String>>,
}

/// Metadata returned by `game.inspect` and `game.compile`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfMetadataOfGame {
    pub name: Option<String>,
    pub count_of_players: Option<i32>,
    pub count_of_board_sites: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfInspectionOfGame {
    pub metadata_of_game: DtoOfMetadataOfGame,
    pub default_options_in_effect: Vec<String>,
    pub categories_of_options: Vec<DtoOfCategoryOfOptions>,
    pub rulesets: Vec<DtoOfRuleset>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfCategoryOfOptions {
    pub index_of_declaration: usize,
    pub heading: String,
    pub tag: String,
    pub tags_of_arguments: Vec<String>,
    pub choices: Vec<DtoOfChoiceOfOption>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfChoiceOfOption {
    pub tag: String,
    pub headings_of_menu: Vec<String>,
    pub selection: String,
    pub description: Option<String>,
    pub priority: i32,
    #[serde(default)]
    pub arguments: Vec<DtoOfArgumentOfOption>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfArgumentOfOption {
    pub name: String,
    pub expression: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfRuleset {
    pub index_of_declaration: usize,
    pub heading: String,
    pub priority: i32,
    pub settings_of_options: Vec<String>,
    pub all_settings_of_options: Vec<Vec<String>>,
    /// JSON object keys are retained in a sorted map. The original DTO order is not
    /// used for identity or configuration generation; complete configuration order
    /// is supplied explicitly by `configurations`.
    #[serde(default)]
    pub variations: BTreeMap<String, Vec<String>>,
    pub configurations: Vec<DtoOfConfigurationOfRuleset>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfConfigurationOfRuleset {
    pub index_of_configuration: usize,
    pub raw_settings_of_options: Vec<String>,
    pub complete_settings_of_options: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfCompilationOfGame {
    pub success_of_compilation: bool,
    pub options_of_request: Vec<String>,
    pub options_in_effect: Vec<String>,
    pub metadata_of_game: Option<DtoOfMetadataOfGame>,
    #[serde(default)]
    pub diagnostics: Vec<DtoOfDiagnosticOfGame>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfDiagnosticOfGame {
    pub code: String,
    pub message: String,
    pub details: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::{
        DtoOfCompilationOfGame, DtoOfInspectionOfGame, RequestToCompileGame, RequestToInspectGame,
    };

    #[test]
    fn inspection_request_uses_the_kotlin_camel_case_contract() {
        let request = RequestToInspectGame {
            content_of_source: Some("(game \"Chess\")".to_owned()),
        };

        let value = serde_json::to_value(request).unwrap();
        assert_eq!(value["contentOfSource"], "(game \"Chess\")");
        assert!(value.get("content_of_source").is_none());
    }

    #[test]
    fn compilation_request_preserves_an_empty_option_selection_list() {
        let request = RequestToCompileGame {
            content_of_source: Some("(game \"Tic-Tac-Toe\")".to_owned()),
            settings_of_options: Some(Vec::new()),
        };

        let value = serde_json::to_value(request).unwrap();
        assert_eq!(value["contentOfSource"], "(game \"Tic-Tac-Toe\")");
        assert_eq!(value["settingsOfOptions"], serde_json::json!([]));
        assert!(value.get("settings_of_options").is_none());
    }

    #[test]
    fn inspection_response_deserializes_the_kotlin_game_dto_shape() {
        let response = serde_json::json!({
            "metadataOfGame": {
                "name": "Fox and Geese",
                "countOfPlayers": 2,
                "countOfBoardSites": 33
            },
            "defaultOptionsInEffect": ["Start Rules/13 Geese"],
            "categoriesOfOptions": [{
                "indexOfDeclaration": 0,
                "heading": "Start Rules",
                "tag": "Start Rules",
                "tagsOfArguments": [],
                "choices": [{
                    "tag": "13 Geese",
                    "headingsOfMenu": ["13 Geese"],
                    "selection": "Start Rules/13 Geese",
                    "description": null,
                    "priority": 0,
                    "arguments": []
                }]
            }],
            "rulesets": [{
                "indexOfDeclaration": 0,
                "heading": "Thirteen Geese",
                "priority": 0,
                "settingsOfOptions": ["Start Rules/13 Geese"],
                "allSettingsOfOptions": [["Start Rules/13 Geese"]],
                "variations": {},
                "configurations": [{
                    "indexOfConfiguration": 0,
                    "rawSettingsOfOptions": ["Start Rules/13 Geese"],
                    "completeSettingsOfOptions": ["Start Rules/13 Geese"]
                }]
            }]
        });

        let inspection: DtoOfInspectionOfGame = serde_json::from_value(response).unwrap();
        assert_eq!(
            inspection.metadata_of_game.name.as_deref(),
            Some("Fox and Geese")
        );
        assert_eq!(
            inspection.default_options_in_effect,
            vec!["Start Rules/13 Geese".to_owned()]
        );
        assert_eq!(
            inspection.categories_of_options[0].choices[0].selection,
            "Start Rules/13 Geese"
        );
        assert_eq!(
            inspection.rulesets[0].configurations[0].complete_settings_of_options,
            vec!["Start Rules/13 Geese".to_owned()]
        );
    }

    #[test]
    fn inspection_response_rejects_previous_contract_field_names() {
        let response = serde_json::json!({
            "gameMetadata": {"name": "Chess", "playerCount": 2},
            "defaultEffectiveOptions": [],
            "categoriesOfOptions": [],
            "rulesets": []
        });

        assert!(serde_json::from_value::<DtoOfInspectionOfGame>(response).is_err());
    }

    #[test]
    fn compilation_response_deserializes_options_in_effect_and_diagnostics() {
        let response = serde_json::json!({
            "successOfCompilation": false,
            "optionsOfRequest": ["Start Rules/99 Geese"],
            "optionsInEffect": [],
            "metadataOfGame": null,
            "diagnostics": [{
                "code": "GAME_COMPILATION_FAILED",
                "message": "Invalid configuration",
                "details": "The option selection is not valid."
            }]
        });

        let compilation: DtoOfCompilationOfGame = serde_json::from_value(response).unwrap();
        assert!(!compilation.success_of_compilation);
        assert_eq!(
            compilation.options_of_request,
            vec!["Start Rules/99 Geese".to_owned()]
        );
        assert_eq!(compilation.diagnostics[0].code, "GAME_COMPILATION_FAILED");
    }
}
