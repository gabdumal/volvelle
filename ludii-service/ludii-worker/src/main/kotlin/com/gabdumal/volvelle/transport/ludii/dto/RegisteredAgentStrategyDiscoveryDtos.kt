package com.gabdumal.volvelle.transport.ludii.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.google.gson.annotations.SerializedName

@RequiredJsonFields("contentOfSource", "selections")
data class RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame(
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
)

@RequiredJsonFields(
    "version",
    "javaVersion",
    "nameOfGame",
    "countOfPlayers",
    "registeredAgentStrategyNames",
)
data class DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame(
    @SerializedName("version") val versionOfLudii: String,
    @SerializedName("javaVersion") val versionOfJava: String,
    @SerializedName("nameOfGame") val nameOfLudiiGame: String,
    val countOfPlayers: Int,
    val registeredAgentStrategyNames: List<String>,
)
