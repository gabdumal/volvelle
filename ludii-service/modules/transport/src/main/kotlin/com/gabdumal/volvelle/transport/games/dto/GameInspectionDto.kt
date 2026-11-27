package com.gabdumal.volvelle.transport.games.dto

/** Metadata extracted from the default game loaded without option overrides. */
data class GameInspectionDto(
    val gameMetadata: GameMetadataDto,
    val defaultEffectiveOptions: List<String>,
    val optionCategories: List<OptionCategoryDto>,
    val rulesets: List<RulesetDto>,
)
