package com.gabdumal.volvelle.transport.games.dto

/** Requests exactly one candidate configuration; an empty settings list is valid. */
data class RequestToCompileGame(
    val contentOfSource: String,
    val settingsOfOptions: List<String>,
)
