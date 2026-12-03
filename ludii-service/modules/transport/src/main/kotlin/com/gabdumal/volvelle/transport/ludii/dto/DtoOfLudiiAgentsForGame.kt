package com.gabdumal.volvelle.transport.ludii.dto

data class RequestToInspectLudiiAgents(
    val contentOfSource: String?,
    val settingsOfOptions: List<String> = emptyList(),
)

data class DtoOfLudiiRegisteredAgent(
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

data class DtoOfLudiiAgentsForGame(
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

data class RequestToInspectLudiiAgentConfigurations(
    val registeredNames: List<String>,
)
