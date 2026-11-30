package com.gabdumal.volvelle.transport.games.dto

/** Metadata extracted from the default game loaded without option overrides. */
data class DtoOfInspectionOfGame(
    val metadataOfGame: DtoOfMetadataOfGame,
    val defaultOptionsInEffect: List<String>,
    val categoriesOfOptions: List<DtoOfCategoryOfOptions>,
    val rulesets: List<DtoOfRuleset>,
)
