mod candidates;
mod dto;
mod errors;
mod generator;
mod naming;

pub use candidates::{CompilationCandidate, generate_compilation_candidates};
pub use dto::{
    CompileGameRequest, GameCompilationDto, GameDiagnosticDto, GameInspectionDto, GameMetadataDto,
    InspectGameRequest, OptionArgumentDto, OptionCategoryDto, OptionChoiceDto,
    RulesetConfigurationDto, RulesetDto,
};
pub use errors::{
    ErrorOfVariantCatalogue, VariantCatalogueDiagnostic, VariantCatalogueDiagnosticSeverity,
};
pub use generator::{
    GeneratedVariantCatalogue, GeneratedVariantCatalogueParts, LudiiGameService,
    generate_variant_catalogue,
};
