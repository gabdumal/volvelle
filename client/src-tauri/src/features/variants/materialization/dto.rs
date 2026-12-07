use serde::{Deserialize, Serialize};
use specta::Type;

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
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfGameMetadata {
    pub name: Option<String>,
    pub count_of_players: Option<i32>,
    pub count_of_board_sites: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResponseOfLudiiGameInspection {
    pub metadata_of_game: DtoOfGameMetadata,
    pub default_options_in_effect: Vec<String>,
    pub categories_of_options: Vec<DtoOfOptionCategory>,
    pub origin_definitions: Vec<OriginDefinitionInLudiiInspection>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OriginDefinitionInLudiiInspection {
    pub kind: String,
    pub display_name: String,
    pub index_of_declaration: usize,
    pub priority: i32,
    pub categories: Vec<CategoryOfOriginDefinitionInLudiiInspection>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CategoryOfOriginDefinitionInLudiiInspection {
    pub heading_of_option_category: String,
    pub selection_mode: String,
    pub selection_of_base: String,
    pub selections: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfOptionCategory {
    pub index_of_declaration: usize,
    pub heading: String,
    pub tag: String,
    pub tags_of_arguments: Vec<String>,
    pub choices: Vec<DtoOfOptionChoice>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfOptionChoice {
    pub headings_of_menu: Vec<String>,
    pub selection: String,
    pub description: Option<String>,
    pub priority: i32,
    #[serde(default)]
    pub arguments: Vec<DtoOfOptionArgument>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfOptionArgument {
    pub name: String,
    pub expression: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResponseOfLudiiGameCompilation {
    pub success_of_compilation: bool,
    pub options_of_request: Vec<String>,
    pub options_in_effect: Vec<String>,
    pub metadata_of_game: Option<DtoOfGameMetadata>,
    #[serde(default)]
    pub diagnostics: Vec<DtoOfGameDiagnostic>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DtoOfGameDiagnostic {
    pub code: String,
    pub message: String,
    pub details: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::{
        RequestToCompileGame, RequestToInspectGame, ResponseOfLudiiGameCompilation,
        ResponseOfLudiiGameInspection,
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
    fn inspection_response_deserializes_named_origin_definitions_without_expanded_configurations() {
        let response = serde_json::json!({
            "metadataOfGame": {"name":"Fox and Geese","countOfPlayers":2,"countOfBoardSites":33},
            "defaultOptionsInEffect": ["Start Rules/13 Geese"],
            "categoriesOfOptions": [{
                "indexOfDeclaration":0,"heading":"Start Rules","tag":"Start Rules","tagsOfArguments":[],
                "choices":[{"headingsOfMenu":["13 Geese"],"selection":"Start Rules/13 Geese","description":null,"priority":0,"arguments":[]}]
            }],
            "originDefinitions": [{
                "kind":"defaultGame","displayName":"Default Game","indexOfDeclaration":0,"priority":0,
                "categories":[{"headingOfOptionCategory":"Start Rules","selectionMode":"fixed","selectionOfBase":"Start Rules/13 Geese","selections":["Start Rules/13 Geese"]}]
            }, {
                "kind":"ruleset","displayName":"Thirteen Geese","indexOfDeclaration":1,"priority":0,
                "categories":[{"headingOfOptionCategory":"Start Rules","selectionMode":"fixed","selectionOfBase":"Start Rules/13 Geese","selections":["Start Rules/13 Geese"]}]
            }]
        });
        let inspection: ResponseOfLudiiGameInspection = serde_json::from_value(response).unwrap();
        assert_eq!(inspection.origin_definitions.len(), 2);
        assert_eq!(
            inspection.origin_definitions[1].display_name,
            "Thirteen Geese"
        );
        assert_eq!(
            inspection.origin_definitions[1].categories[0].selection_mode,
            "fixed"
        );
    }

    #[test]
    fn inspection_response_rejects_the_old_ruleset_cartesian_contract() {
        let response = serde_json::json!({
            "metadataOfGame": {}, "defaultOptionsInEffect": [], "categoriesOfOptions": [], "rulesets": []
        });
        assert!(serde_json::from_value::<ResponseOfLudiiGameInspection>(response).is_err());
    }

    #[test]
    fn compilation_response_deserializes_options_in_effect_and_diagnostics() {
        let response = serde_json::json!({
            "successOfCompilation":false,"optionsOfRequest":["Start Rules/99 Geese"],"optionsInEffect":[],"metadataOfGame":null,
            "diagnostics":[{"code":"GAME_COMPILATION_FAILED","message":"Invalid configuration","details":"The option selection is not valid."}]
        });
        let compilation: ResponseOfLudiiGameCompilation = serde_json::from_value(response).unwrap();
        assert!(!compilation.success_of_compilation);
        assert_eq!(compilation.options_of_request, vec!["Start Rules/99 Geese"]);
        assert_eq!(compilation.diagnostics[0].code, "GAME_COMPILATION_FAILED");
    }

    #[test]
    fn compilation_request_preserves_an_empty_selection_list() {
        let request = RequestToCompileGame {
            content_of_source: Some("(game \"Tic-Tac-Toe\")".to_owned()),
            settings_of_options: Some(Vec::new()),
        };
        let value = serde_json::to_value(request).unwrap();
        assert_eq!(value["settingsOfOptions"], serde_json::json!([]));
    }
}
