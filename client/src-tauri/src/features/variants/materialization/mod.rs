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
pub use errors::{
    DiagnosticOfAutomaticVariantMaterialization, ErrorOfAutomaticVariantMaterialization,
    SeverityOfAutomaticVariantMaterializationDiagnostic,
};
pub use generator::{
    PartsOfAutomaticVariantMaterialization, ResultOfAutomaticVariantMaterialization,
    ServiceForLudiiGame, materialize_automatic_variants,
};
