use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Rust representation of Kotlin's `InspectGameRequest`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectGameRequest {
    pub source_content: Option<String>,
}

/// Rust representation of Kotlin's `CompileGameRequest`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileGameRequest {
    pub source_content: Option<String>,
    pub option_settings: Option<Vec<String>>,
}

/// Metadata returned by `game.inspect` and `game.compile`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameMetadataDto {
    pub name: Option<String>,
    pub player_count: Option<i32>,
    pub board_site_count: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameInspectionDto {
    pub game_metadata: GameMetadataDto,
    pub default_effective_options: Vec<String>,
    pub option_categories: Vec<OptionCategoryDto>,
    pub rulesets: Vec<RulesetDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptionCategoryDto {
    pub declaration_index: usize,
    pub heading: String,
    pub tag: String,
    pub arg_tags: Vec<String>,
    pub choices: Vec<OptionChoiceDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptionChoiceDto {
    pub tag: String,
    pub menu_headings: Vec<String>,
    pub selection: String,
    pub description: Option<String>,
    pub priority: i32,
    #[serde(default)]
    pub arguments: Vec<OptionArgumentDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptionArgumentDto {
    pub name: String,
    pub expression: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RulesetDto {
    pub declaration_index: usize,
    pub heading: String,
    pub priority: i32,
    pub option_settings: Vec<String>,
    pub all_option_settings: Vec<Vec<String>>,
    /// JSON object keys are retained in a sorted map. The original DTO order is not
    /// used for identity or configuration generation; complete configuration order
    /// is supplied explicitly by `configurations`.
    #[serde(default)]
    pub variations: BTreeMap<String, Vec<String>>,
    pub configurations: Vec<RulesetConfigurationDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RulesetConfigurationDto {
    pub configuration_index: usize,
    pub raw_option_settings: Vec<String>,
    pub complete_option_settings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameCompilationDto {
    pub successful: bool,
    pub requested_options: Vec<String>,
    pub effective_options: Vec<String>,
    pub game_metadata: Option<GameMetadataDto>,
    #[serde(default)]
    pub diagnostics: Vec<GameDiagnosticDto>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameDiagnosticDto {
    pub code: String,
    pub message: String,
    pub details: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::{CompileGameRequest, GameCompilationDto, GameInspectionDto, InspectGameRequest};

    #[test]
    fn inspection_request_uses_the_kotlin_camel_case_contract() {
        let request = InspectGameRequest {
            source_content: Some("(game \"Chess\")".to_owned()),
        };

        let value = serde_json::to_value(request).unwrap();
        assert_eq!(value["sourceContent"], "(game \"Chess\")");
        assert!(value.get("source_content").is_none());
    }

    #[test]
    fn compilation_request_preserves_an_empty_option_selection_list() {
        let request = CompileGameRequest {
            source_content: Some("(game \"Tic-Tac-Toe\")".to_owned()),
            option_settings: Some(Vec::new()),
        };

        let value = serde_json::to_value(request).unwrap();
        assert_eq!(value["sourceContent"], "(game \"Tic-Tac-Toe\")");
        assert_eq!(value["optionSettings"], serde_json::json!([]));
        assert!(value.get("option_settings").is_none());
    }

    #[test]
    fn inspection_response_deserializes_the_kotlin_game_dto_shape() {
        let response = serde_json::json!({
            "gameMetadata": {
                "name": "Fox and Geese",
                "playerCount": 2,
                "boardSiteCount": 33
            },
            "defaultEffectiveOptions": ["Start Rules/13 Geese"],
            "optionCategories": [{
                "declarationIndex": 0,
                "heading": "Start Rules",
                "tag": "Start Rules",
                "argTags": [],
                "choices": [{
                    "tag": "13 Geese",
                    "menuHeadings": ["13 Geese"],
                    "selection": "Start Rules/13 Geese",
                    "description": null,
                    "priority": 0,
                    "arguments": []
                }]
            }],
            "rulesets": [{
                "declarationIndex": 0,
                "heading": "Thirteen Geese",
                "priority": 0,
                "optionSettings": ["Start Rules/13 Geese"],
                "allOptionSettings": [["Start Rules/13 Geese"]],
                "variations": {},
                "configurations": [{
                    "configurationIndex": 0,
                    "rawOptionSettings": ["Start Rules/13 Geese"],
                    "completeOptionSettings": ["Start Rules/13 Geese"]
                }]
            }]
        });

        let inspection: GameInspectionDto = serde_json::from_value(response).unwrap();
        assert_eq!(
            inspection.game_metadata.name.as_deref(),
            Some("Fox and Geese")
        );
        assert_eq!(
            inspection.default_effective_options,
            vec!["Start Rules/13 Geese".to_owned()]
        );
        assert_eq!(
            inspection.option_categories[0].choices[0].selection,
            "Start Rules/13 Geese"
        );
        assert_eq!(
            inspection.rulesets[0].configurations[0].complete_option_settings,
            vec!["Start Rules/13 Geese".to_owned()]
        );
    }

    #[test]
    fn compilation_response_deserializes_effective_options_and_diagnostics() {
        let response = serde_json::json!({
            "successful": false,
            "requestedOptions": ["Start Rules/99 Geese"],
            "effectiveOptions": [],
            "gameMetadata": null,
            "diagnostics": [{
                "code": "GAME_COMPILATION_FAILED",
                "message": "Invalid configuration",
                "details": "The option selection is not valid."
            }]
        });

        let compilation: GameCompilationDto = serde_json::from_value(response).unwrap();
        assert!(!compilation.successful);
        assert_eq!(
            compilation.requested_options,
            vec!["Start Rules/99 Geese".to_owned()]
        );
        assert_eq!(compilation.diagnostics[0].code, "GAME_COMPILATION_FAILED");
    }
}
