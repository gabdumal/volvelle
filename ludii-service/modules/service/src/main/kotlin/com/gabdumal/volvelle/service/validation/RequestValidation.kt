package com.gabdumal.volvelle.service.validation

import org.eclipse.lsp4j.jsonrpc.ResponseErrorException
import org.eclipse.lsp4j.jsonrpc.messages.ResponseError
import org.eclipse.lsp4j.jsonrpc.messages.ResponseErrorCode

/** Returns the required Ludii source or produces the shared JSON-RPC invalid-params error. */
fun requireContentOfSource(contentOfSource: String?): String =
    contentOfSource
        ?.takeIf(String::isNotBlank)
        ?: throw invalidRequest("contentOfSource is required and must contain a .lud description.")

/** Creates the consistent invalid-request error used by all source-backed RPC handlers. */
fun invalidRequest(message: String): ResponseErrorException =
    ResponseErrorException(
        ResponseError(ResponseErrorCode.InvalidParams, message, mapOf("code" to "INVALID_REQUEST")),
    )
