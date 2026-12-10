package com.gabdumal.volvelle.transport.games.dto

/** Immutable option and origin-definition vocabulary extracted from a default-loaded game. */
data class ResponseOfLudiiGameInspection(
    val categoriesOfOptions: List<OptionCategory>,
    val originDefinitions: List<OriginDefinitionInLudiiInspection>,
)
