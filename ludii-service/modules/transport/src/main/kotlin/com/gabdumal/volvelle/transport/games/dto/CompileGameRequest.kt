package com.gabdumal.volvelle.transport.games.dto

/** Requests exactly one candidate configuration; an empty list is valid. */
data class CompileGameRequest(
    val sourceContent: String? = null,
    val optionSettings: List<String>? = null,
)
