package com.gabdumal.volvelle.transport.games.dto

/** Immutable configuration vocabulary extracted from the default-loaded Ludii game. */
data class DtoOfGameInspection(
    val metadataOfGame: DtoOfGameMetadata,
    val defaultOptionsInEffect: List<String>,
    val categoriesOfOptions: List<DtoOfOptionCategory>,
    val originDefinitions: List<DtoOfOriginDefinition>,
)
