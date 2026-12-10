package com.gabdumal.volvelle.transport.games.dto

/** Immutable Option, Item, and Origin vocabulary extracted from a default-loaded game. */
data class ResponseOfLudiiGameInspection(
    val options: List<OptionOfLudiiGameInspection>,
    val originDefinitions: List<OriginDefinitionInLudiiInspection>,
)
