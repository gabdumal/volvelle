package com.gabdumal.volvelle.transport.ludii.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption

@RequiredJsonFields("contentOfSource", "selections")
data class RequestToListLudiiAgentsForGame(
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
)

@RequiredJsonFields(
    "version",
    "javaVersion",
    "nameOfGame",
    "countOfPlayers",
    "registeredAgentNames",
)
data class LudiiAgentsForGame(
    val version: String,
    val javaVersion: String,
    val nameOfGame: String,
    val countOfPlayers: Int,
    val registeredAgentNames: List<String>,
)
