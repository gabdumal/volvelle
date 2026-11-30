mod candidates;
mod dto;
mod errors;
mod generator;
mod naming;

pub use candidates::{CandidateForCompilation, generate_compilation_candidates};
pub use dto::{
    DtoOfArgumentOfOption, DtoOfCategoryOfOptions, DtoOfChoiceOfOption, DtoOfCompilationOfGame,
    DtoOfConfigurationOfRuleset, DtoOfDiagnosticOfGame, DtoOfInspectionOfGame, DtoOfMetadataOfGame,
    DtoOfRuleset, RequestToCompileGame, RequestToInspectGame,
};
pub use errors::{
    DiagnosticOfVariantCatalogue, ErrorOfCatalogueOfVariants,
    SeverityOfDiagnosticOfVariantCatalogue,
};
pub use generator::{
    CatalogueOfGeneratedVariants, PartsOfCatalogueOfGeneratedVariants, ServiceForLudiiGame,
    generate_catalogue_of_variants,
};
