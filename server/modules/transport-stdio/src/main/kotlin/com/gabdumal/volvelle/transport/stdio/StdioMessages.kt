package com.gabdumal.volvelle.transport.stdio

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable
data class StdioRequest(
    val id: String,
    val method: String,
    val params: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class StdioResponse(
    val id: String?,
    val result: JsonObject? = null,
    val error: StdioError? = null,
)

@Serializable
data class StdioError(
    val code: String,
    val message: String,
)
