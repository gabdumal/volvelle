package com.gabdumal.volvelle.transport.games.dto

/** Exact, required source text of the imported .lud description. */
data class RequestToInspectGame(
    val contentOfSource: String,
)
