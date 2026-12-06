package com.gabdumal.volvelle.transport.games.dto

/** Metadata extracted from the default game loaded without option overrides. */
data class DtoOfGameInspection(
    val metadataOfGame: DtoOfGameMetadata,
    val defaultOptionsInEffect: List<String>,
    val categoriesOfOptions: List<DtoOfOptionCategory>,
    val rulesets: List<DtoOfRuleset>,
)
