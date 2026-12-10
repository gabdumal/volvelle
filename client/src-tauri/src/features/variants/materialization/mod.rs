mod dto;
mod errors;
mod generator;

pub use dto::{
    GameDiagnostic, ItemOfLudiiOption, KindOfOriginDefinitionInLudiiInspection,
    OptionDefinitionOfOriginInLudiiInspection, OptionOfLudiiGameInspection,
    OriginDefinitionInLudiiInspection, RequestToCompileGame, RequestToInspectGame,
    ResponseOfLudiiGameCompilation, ResponseOfLudiiGameInspection,
    SelectionModeOfOriginDefinitionInLudiiInspection, SelectionOfOption,
};
pub use errors::ErrorOfAutomaticVariantMaterialization;
pub use generator::{
    PartsOfAutomaticVariantMaterialization, ServiceForLudiiGame, materialize_automatic_variants,
};
