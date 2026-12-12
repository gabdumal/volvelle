package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/** Exact, required source text of the imported .lud description. */
@RequiredJsonFields("contentOfSource")
data class RequestToInspectGame(
    val contentOfSource: String,
)
