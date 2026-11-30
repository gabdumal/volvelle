package com.gabdumal.volvelle.transport.games.dto

data class DtoOfConfigurationOfRuleset(
    val indexOfConfiguration: Int,
    val rawSettingsOfOptions: List<String>,
    val completeSettingsOfOptions: List<String>,
)
