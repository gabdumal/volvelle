mod dto;
mod errors;
mod generator;

pub use dto::{
    CategoryOfOriginDefinitionInLudiiInspection, DtoOfGameDiagnostic, DtoOfGameMetadata,
    DtoOfOptionArgument, DtoOfOptionCategory, DtoOfOptionChoice, OriginDefinitionInLudiiInspection,
    RequestToCompileGame, RequestToInspectGame, ResponseOfLudiiGameCompilation,
    ResponseOfLudiiGameInspection,
};
pub use errors::{
    DiagnosticOfAutomaticVariantMaterialization, ErrorOfAutomaticVariantMaterialization,
    SeverityOfAutomaticVariantMaterializationDiagnostic,
};
pub use generator::{
    PartsOfAutomaticVariantMaterialization, ResultOfAutomaticVariantMaterialization,
    ServiceForLudiiGame, materialize_automatic_variants,
};
