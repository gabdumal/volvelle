package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/** Immutable Option, Item, and Origin vocabulary extracted from a default-loaded game. */
@RequiredJsonFields("options", "originDefinitions")
data class ResponseOfLudiiGameInspection(
    val options: List<OptionOfLudiiGameInspection>,
    val originDefinitions: List<OriginDefinitionInLudiiInspection>,
)
