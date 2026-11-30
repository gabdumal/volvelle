# Code naming conventions

Use a consistent **head noun + relationship preposition + subject** form for application-owned compound identifiers. Put the thing being defined first, then explain its relationship to the next noun. Choose the preposition that expresses the actual relationship: `Of`, `For`, `From`, `To`, `With`, `By`, `In`, and others are all valid.

## Preferred forms

| Purpose                                  | Preferred name                 | Avoid                         |
| ---------------------------------------- | ------------------------------ | ----------------------------- |
| A table for entities                     | `DataTableOfEntities`          | `EntityDataTable`             |
| A button for an entity name              | `ButtonForEntityName`          | `EntityNameButton`            |
| A resource detail section                | `SectionOfResourceDetails`     | `ResourceDetailsSection`      |
| A project's table                        | `TableOfProjects`              | `ProjectsTable`               |
| A mobile row for a resource              | `MobileRowOfResource`          | `ResourceMobileRow`           |
| A DataTable toolbar                      | `ToolbarOfDataTable`           | `DataTableToolbar`            |
| A sortable-column header                 | `HeaderForSortableColumn`      | `SortableColumnHeader`        |
| A link to a Variant                      | `LinkToVariant`                | `VariantNameLink`             |
| A fingerprint of a configuration         | `FingerprintOfConfiguration`   | `ConfigurationFingerprint`    |
| Attributes used to build a Project       | `AttributesOfProject`          | `ProjectAttributes`           |
| A Variant origin                         | `OriginOfVariant`              | `VariantOrigin`               |
| Metadata of a game                       | `MetadataOfGame`               | `GameMetadata`                |
| A diagnostic of a catalogue              | `DiagnosticOfVariantCatalogue` | `VariantCatalogueDiagnostic`  |
| A catalogue DTO                          | `DtoOfCatalogueOfVariants`     | `DtoOfVariantCatalogue`       |
| The source-file name                     | `nameOfSourceFile`             | `sourceFileName`              |
| The number of candidates                 | `countOfCandidates`            | `candidateCount`              |
| The options that are in effect           | `optionsInEffect`              | `effectiveOptions`            |
| The options echoed from a request        | `optionsOfRequest`             | `requestedOptions`            |
| The index of a configuration             | `indexOfConfiguration`         | `configurationIndex`          |
| The index of a declaration               | `indexOfDeclaration`           | `rulesetDeclarationIndex`     |
| A selection not in effect                | `OPTIONS_NOT_IN_EFFECT`        | `OPTION_SETTINGS_NOT_APPLIED` |
| JSON of options in effect (SQL)          | `json_of_options_in_effect`    | `json_of_effective_options`   |
| JSON of options of a request (SQL)       | `json_of_options_of_request`   | `json_of_requested_options`   |
| JSON of game metadata (SQL)              | `json_of_metadata_of_game`     | `json_of_game_metadata`       |
| A table of Prototype Variants            | `variants_of_prototype`        | `prototype_variants`          |
| A missing Project error                  | `ProjectNotFound`              | `ProjectWasNotFound`          |
| An invalid Project identifier error code | `INVALID_ID_OF_PROJECT`        | `PROJECT_ID_IS_INVALID`       |
| A command to retrieve a Prototype        | `get_prototype_of_project`     | `prototypes_get`              |

Do not force `Of` where another preposition is more accurate. For example, use `ErrorFromCommandTransport`, `ButtonForEntityName`, `LinkToVariant`, and `CandidateForCompilation`.

## Casing and filenames

- TypeScript components, types, and classes use PascalCase: `DataTableOfEntities`.
- TypeScript functions, hooks, and values use lower camelCase. Action functions start with a verb (`createColumnsOfEntity`, `loadEntityOfRoute`); named values put the head noun first (`columnsOfProject`, `optionsOfQuery`).
- Rust types use PascalCase and functions/values use snake_case while preserving the same word order: `AttributesOfProject`, `attributes_of_project`, `FingerprintOfConfiguration`.
- Constants retain the repository's uppercase-underscore convention.
- TypeScript source filenames use kebab-case and follow the exported concept: `data-table-of-entities.tsx`, `api-of-project.ts`, `page-for-project-details.tsx`.
- Rust module filenames use snake_case and follow the same word order when their name is a compound concept.
- Props types use `PropsOf...`; DTO and domain contract types use `DtoOf...` or their established contract vocabulary.

## Scope and exceptions

Apply this convention to application-owned compound components, interfaces, types, functions, values, filenames, DTOs, API commands, error identifiers, and SQL identifiers across the TypeScript, Rust, and Kotlin source.

For action-oriented functions and API commands, use verb-first names (`create_project`, `get_prototype_of_project`, `update_activation_of_variants`). For data and type names, put the head noun first (`DtoOfCatalogueOfVariants`, `OriginOfVariant`, `MetadataOfGame`). Error names should identify the error subject before its state (`ProjectNotFound`, `NameOfSourceFileTooLong`, `InvalidIdOfProject`). SQL table and column names follow the same order (`variants_of_prototype`, `key_of_name`, `count_of_candidates`).

Do not add prepositions to single, unambiguous names (`Project`, `Variant`, `Page`, `Route`) or action-first function names. Keep established framework/library terminology (`QueryClient`, TanStack's `queryOptions`, `Navigation API`) and external framework properties (`routeId`, `queryKey`) as defined by their owners.

Use one canonical term for one concept across layers. For example, a Variant and a compilation response both expose `optionsInEffect`; a catalogue diagnostic echoes `optionsOfRequest`; and provenance uses `indexOfDeclaration` and `indexOfConfiguration`. Do not retain synonymous field names such as `effectiveOptions` or `requestedOptions` in parallel. Tauri commands, Specta DTOs, Kotlin sidecar JSON-RPC DTOs, serialized API fields, error-code constants, and SQL identifiers are coordinated contracts within this application. When they are renamed, update the Rust definitions, generated TypeScript bindings, frontend schemas and call sites together. For persisted SQL identifiers in a released application, never rewrite released migration history: add a forward migration that renames tables, columns, indexes, and triggers while preserving data. Before the initial schema is released, keep the complete canonical schema in the single `0001` migration.

The Kotlin Ludii sidecar is part of this application's coordinated contract. Apply the same noun-first word order to its DTO class names and serialized fields, and update the Rust adapter DTOs, request construction, response deserialization, sidecar implementation, and tests together. Kotlin JSON-RPC fields use lower camelCase with the same noun-first word order (for example, `metadataOfGame`, `countOfPlayers`, `countOfBoardSites`, `contentOfSource`, and `successOfCompilation`). Keep names required by the external Ludii library itself unchanged.

Generated Specta files should be regenerated from the canonical Rust contracts; do not edit them manually as the normal workflow. Keep names concise. The goal is predictable compound names, not adding a preposition to every identifier.

## Application-owned adapter and test names

Use the same noun-first order for service adapters, handlers, mappers, and test types; do not switch back to subject-first names in the Kotlin sidecar or its tests.

| Purpose                               | Preferred name                  | Avoid                     |
| ------------------------------------- | ------------------------------- | ------------------------- |
| An implementation of the Game service | `ImplementationOfServiceOfGame` | `GameServiceImpl`         |
| A handler of game compilation         | `HandlerOfCompilationOfGame`    | `GameCompilationHandler`  |
| An inspector of a Ludii game          | `InspectorOfLudiiGame`          | `LudiiGameInspector`      |
| A mapper of Ludii rulesets            | `MapperOfLudiiRulesets`         | `LudiiRulesetMapper`      |
| The result of game compilation        | `ResultOfGameCompilation`       | `CompiledGame`            |
| A test of the Game service contract   | `TestOfContractOfServiceOfGame` | `GameServiceContractTest` |

Use noun-first names for local values too (`serviceOfGame`, `loaderOfGame`, `optionsOfGame`). Action-oriented functions remain verb-first (`compileGame`, `loadDefault`, `generate_catalogue_of_variants`).

The convention applies to application-owned identifiers, not names owned by an external library. Keep external API members such as Ludii's `gameOptions()` and TanStack's `queryKey` unchanged. Keep legacy serialized field names only as explicit deserialization aliases or negative compatibility tests; never emit them as the canonical contract.
