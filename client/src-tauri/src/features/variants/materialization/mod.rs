mod dto;
mod errors;
mod generator;

pub use dto::{
    CategoryOfOriginDefinitionInLudiiInspection, GameDiagnostic, GameMetadata,
    KindOfOriginDefinitionInLudiiInspection, OptionArgument, OptionCategory, OptionChoice,
    OriginDefinitionInLudiiInspection, RequestToCompileGame, RequestToInspectGame,
    ResponseOfLudiiGameCompilation, ResponseOfLudiiGameInspection,
    SelectionModeOfOriginDefinitionInLudiiInspection,
};
pub use errors::ErrorOfAutomaticVariantMaterialization;
pub use generator::{
    PartsOfAutomaticVariantMaterialization, ServiceForLudiiGame, materialize_automatic_variants,
};
