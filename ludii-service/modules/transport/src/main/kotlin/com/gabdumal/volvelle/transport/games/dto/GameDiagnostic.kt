package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

@RequiredJsonFields("code", "message")
data class GameDiagnostic(
    val code: String,
    val message: String,
    val details: String? = null,
)
