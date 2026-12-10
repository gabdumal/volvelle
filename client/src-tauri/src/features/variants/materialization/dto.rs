use serde::{Deserialize, Serialize};
use specta::Type;

/// Rust representation of Kotlin's `RequestToInspectGame`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestToInspectGame {
    pub content_of_source: String,
}

/// A selected Option–Item pair in the language-neutral Kotlin transport contract.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SelectionOfOption {
    pub name_of_option: String,
    pub name_of_item: String,
}

/// Rust representation of Kotlin's `RequestToCompileGame`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestToCompileGame {
    pub content_of_source: String,
    pub selections: Vec<SelectionOfOption>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResponseOfLudiiGameInspection {
    pub options: Vec<OptionOfLudiiGameInspection>,
    pub origin_definitions: Vec<OriginDefinitionInLudiiInspection>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum KindOfOriginDefinitionInLudiiInspection {
    DefaultGame,
    Ruleset,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SelectionModeOfOriginDefinitionInLudiiInspection {
    Fixed,
    Variation,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OriginDefinitionInLudiiInspection {
    pub kind: KindOfOriginDefinitionInLudiiInspection,
    pub display_name: String,
    pub index_of_declaration: usize,
    pub options: Vec<OptionDefinitionOfOriginInLudiiInspection>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptionDefinitionOfOriginInLudiiInspection {
    pub name_of_option: String,
    pub selection_mode: SelectionModeOfOriginDefinitionInLudiiInspection,
    pub name_of_base_item: String,
    pub names_of_allowed_items: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptionOfLudiiGameInspection {
    pub index_of_declaration: usize,
    pub name: String,
    pub items: Vec<ItemOfLudiiOption>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemOfLudiiOption {
    pub name: String,
    pub description: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResponseOfLudiiGameCompilation {
    pub success_of_compilation: bool,
    #[serde(default)]
    pub diagnostics: Vec<GameDiagnostic>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GameDiagnostic {
    pub code: String,
    pub message: String,
    pub details: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::{
        KindOfOriginDefinitionInLudiiInspection, RequestToCompileGame, RequestToInspectGame,
        ResponseOfLudiiGameCompilation, ResponseOfLudiiGameInspection, SelectionOfOption,
    };

    #[test]
    fn inspection_request_uses_the_kotlin_camel_case_contract() {
        let request = RequestToInspectGame {
            content_of_source: "(game \"Chess\")".to_owned(),
        };
        let value = serde_json::to_value(request).unwrap();
        assert_eq!(value["contentOfSource"], "(game \"Chess\")");
        assert!(value.get("content_of_source").is_none());
    }

    #[test]
    fn inspection_response_deserializes_options_items_and_origin_definitions() {
        let response = serde_json::json!({
            "options": [{
                "indexOfDeclaration": 0,
                "name": "Board Size",
                "items": [{"name": "7x7", "description": "Seven by seven"}]
            }],
            "originDefinitions": [{
                "kind": "defaultGame",
                "displayName": "Default game",
                "indexOfDeclaration": 0,
                "options": [{
                    "nameOfOption": "Board Size",
                    "selectionMode": "fixed",
                    "nameOfBaseItem": "7x7",
                    "namesOfAllowedItems": ["7x7"]
                }]
            }]
        });
        let inspection: ResponseOfLudiiGameInspection =
            serde_json::from_value(response.clone()).unwrap();
        assert_eq!(
            inspection.options[0].items[0].description.as_deref(),
            Some("Seven by seven")
        );
        assert_eq!(
            inspection.origin_definitions[0].kind,
            KindOfOriginDefinitionInLudiiInspection::DefaultGame
        );

        let mut unsupported_kind = response;
        unsupported_kind["originDefinitions"][0]["kind"] = serde_json::json!("unknown");
        assert!(serde_json::from_value::<ResponseOfLudiiGameInspection>(unsupported_kind).is_err());
    }

    #[test]
    fn compilation_response_contains_only_success_and_diagnostics() {
        let response = serde_json::json!({
            "successOfCompilation": false,
            "diagnostics": [{"code":"GAME_COMPILATION_FAILED","message":"Invalid configuration","details":null}]
        });
        let compilation: ResponseOfLudiiGameCompilation = serde_json::from_value(response).unwrap();
        assert!(!compilation.success_of_compilation);
        assert_eq!(compilation.diagnostics[0].code, "GAME_COMPILATION_FAILED");
    }

    #[test]
    fn compilation_request_uses_structured_option_item_selections() {
        let request = RequestToCompileGame {
            content_of_source: "(game \"Tic-Tac-Toe\")".to_owned(),
            selections: vec![SelectionOfOption {
                name_of_option: "Board Size".to_owned(),
                name_of_item: "7x7".to_owned(),
            }],
        };
        let value = serde_json::to_value(request).unwrap();
        assert_eq!(value["selections"][0]["nameOfOption"], "Board Size");
        assert_eq!(value["selections"][0]["nameOfItem"], "7x7");
        assert!(value.get("settingsOfOptions").is_none());
    }
}
