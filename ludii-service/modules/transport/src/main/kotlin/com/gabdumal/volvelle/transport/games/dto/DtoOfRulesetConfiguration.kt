package com.gabdumal.volvelle.transport.games.dto

data class DtoOfRulesetConfiguration(
    val indexOfConfiguration: Int,
    val rawSettingsOfOptions: List<String>,
    val completeSettingsOfOptions: List<String>,
)
