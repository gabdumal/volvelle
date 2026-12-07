mod dto;
mod errors;
mod generator;

pub use dto::{
    DtoOfGameCompilation, DtoOfGameDiagnostic, DtoOfGameInspection, DtoOfGameMetadata,
    DtoOfOptionArgument, DtoOfOptionCategory, DtoOfOptionChoice, DtoOfOriginDefinition,
    DtoOfOriginDefinitionCategory, RequestToCompileGame, RequestToInspectGame,
};
pub use errors::{
    DiagnosticOfAutomaticVariantMaterialization, ErrorOfAutomaticVariantMaterialization,
    SeverityOfAutomaticVariantMaterializationDiagnostic,
};
pub use generator::{
    PartsOfAutomaticVariantMaterialization, ResultOfAutomaticVariantMaterialization,
    ServiceForLudiiGame, materialize_automatic_variants,
};
