package com.gabdumal.volvelle.transport.ludii.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption

@RequiredJsonFields("contentOfSource", "selections")
data class RequestToInspectLudiiAgents(
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
)

@RequiredJsonFields("registeredName", "seedability", "seedabilityDetails")
data class LudiiRegisteredAgent(
    val registeredName: String,
    val className: String?,
    val friendlyName: String?,
    val defaultMaxSecondsPerMove: Double?,
    val defaultMaxIterationsPerMove: Int?,
    val defaultMaxSearchDepthPerMove: Int?,
    val defaultLeniency: Double?,
    val seedability: String,
    val seedabilityDetails: String,
    val error: String? = null,
)

@RequiredJsonFields(
    "version",
    "javaVersion",
    "nameOfGame",
    "countOfPlayers",
    "isAlternating",
    "isSimultaneous",
    "isStochastic",
    "gameRandomnessSeedability",
    "gameRandomnessSeedabilityDetails",
    "registeredAgentNames",
    "notes",
)
data class LudiiAgentsForGame(
    val version: String,
    val javaVersion: String,
    val nameOfGame: String,
    val countOfPlayers: Int,
    val isAlternating: Boolean,
    val isSimultaneous: Boolean,
    val isStochastic: Boolean,
    val gameRandomnessSeedability: String,
    val gameRandomnessSeedabilityDetails: String,
    val registeredAgentNames: List<String>,
    val notes: List<String>,
)

@RequiredJsonFields("registeredNames")
data class RequestToInspectLudiiAgentConfigurations(
    val registeredNames: List<String>,
)
