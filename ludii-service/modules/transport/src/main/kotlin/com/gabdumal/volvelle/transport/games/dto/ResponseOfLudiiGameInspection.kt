package com.gabdumal.volvelle.transport.games.dto

/** Immutable configuration vocabulary extracted from the default-loaded Ludii game. */
data class ResponseOfLudiiGameInspection(
    val metadataOfGame: GameMetadata,
    val defaultOptionsInEffect: List<String>,
    val categoriesOfOptions: List<OptionCategory>,
    val originDefinitions: List<OriginDefinitionInLudiiInspection>,
)
