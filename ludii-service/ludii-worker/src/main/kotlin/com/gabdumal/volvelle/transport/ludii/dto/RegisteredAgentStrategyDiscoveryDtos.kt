package com.gabdumal.volvelle.transport.ludii.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption

@RequiredJsonFields("contentOfSource", "selections")
data class RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame(
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
)

@RequiredJsonFields(
    "versionOfLudii",
    "versionOfJava",
    "nameOfLudiiGame",
    "countOfPlayers",
    "registeredAgentStrategyNames",
)
data class DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame(
    val versionOfLudii: String,
    val versionOfJava: String,
    val nameOfLudiiGame: String,
    val countOfPlayers: Int,
    val registeredAgentStrategyNames: List<String>,
)
