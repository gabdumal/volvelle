package com.gabdumal.volvelle.transport.games.dto

/** Requests exactly one candidate configuration; an empty list is valid. */
data class RequestToCompileGame(
    val contentOfSource: String? = null,
    val settingsOfOptions: List<String>? = null,
)
