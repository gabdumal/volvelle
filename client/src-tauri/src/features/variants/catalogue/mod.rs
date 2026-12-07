mod dto;
mod errors;
mod generator;

pub use dto::{
    DtoOfGameCompilation, DtoOfGameDiagnostic, DtoOfGameInspection, DtoOfGameMetadata,
    DtoOfOptionArgument, DtoOfOptionCategory, DtoOfOptionChoice, DtoOfOriginDefinition,
    DtoOfOriginDefinitionCategory, RequestToCompileGame, RequestToInspectGame,
};
pub use errors::{
    DiagnosticOfAutomaticVariantMaterialization, ErrorOfVariantCatalogue,
    SeverityOfAutomaticVariantMaterializationDiagnostic,
};
pub use generator::{
    CatalogueOfGeneratedVariants, PartsOfGeneratedVariantCatalogue, ServiceForLudiiGame,
    generate_catalogue_of_variants,
};
