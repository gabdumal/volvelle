mod candidates;
mod dto;
mod errors;
mod generator;

pub use candidates::{CandidateForCompilation, generate_compilation_candidates};
pub use dto::{
    DtoOfGameCompilation, DtoOfGameDiagnostic, DtoOfGameInspection, DtoOfGameMetadata,
    DtoOfOptionArgument, DtoOfOptionCategory, DtoOfOptionChoice, DtoOfRuleset,
    DtoOfRulesetConfiguration, RequestToCompileGame, RequestToInspectGame,
};
pub use errors::{
    DiagnosticOfVariantCatalogue, ErrorOfVariantCatalogue, SeverityOfVariantCatalogueDiagnostic,
};
pub use generator::{
    CatalogueOfGeneratedVariants, PartsOfGeneratedVariantCatalogue, ServiceForLudiiGame,
    generate_catalogue_of_variants,
};
