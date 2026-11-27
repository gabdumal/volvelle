package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.inspection.LudiiGameInspector
import com.gabdumal.volvelle.service.ludii.loading.LudiiGameLoader
import com.gabdumal.volvelle.service.ludii.loading.LudiiOperationException
import com.gabdumal.volvelle.service.ludii.loading.SourceMaterializationException
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.transport.games.dto.GameInspectionDto
import com.gabdumal.volvelle.transport.games.dto.InspectGameRequest
import org.eclipse.lsp4j.jsonrpc.ResponseErrorException
import org.eclipse.lsp4j.jsonrpc.messages.ResponseError
import org.eclipse.lsp4j.jsonrpc.messages.ResponseErrorCode

class GameInspectionHandler(
    private val loader: LudiiGameLoader,
    private val inspector: LudiiGameInspector,
) {
    fun inspect(request: InspectGameRequest): GameInspectionDto = inspectSource(validatedSourceContent(request))

    private fun validatedSourceContent(request: InspectGameRequest): String =
        request.sourceContent
            ?.takeIf(String::isNotBlank)
            ?: throw invalidRequest("sourceContent is required and must contain a .lud description.")

    private fun inspectSource(sourceContent: String): GameInspectionDto =
        try {
            loader.withMaterializedSource(sourceContent) { sourceFile ->
                executeLudiiOperation("inspect the game") {
                    val game = loader.loadDefault(sourceFile)
                    inspector.inspect(game)
                }
            }
        } catch (exception: SourceMaterializationException) {
            throw serviceError(
                code = "SOURCE_MATERIALIZATION_FAILED",
                message = "The .lud source could not be prepared for inspection.",
                cause = exception,
            )
        } catch (exception: LudiiOperationException) {
            logFailure("Game inspection failed", exception)
            throw serviceError(
                code = "GAME_LOAD_FAILED",
                message = "Ludii could not load the supplied game description.",
                cause = exception,
            )
        }

    private fun invalidRequest(message: String) =
        ResponseErrorException(
            ResponseError(ResponseErrorCode.InvalidParams, message, mapOf("code" to "INVALID_REQUEST")),
        )

    private fun serviceError(
        code: String,
        message: String,
        cause: Throwable,
    ) = ResponseErrorException(
        ResponseError(
            ResponseErrorCode.InternalError,
            message,
            mapOf("code" to code, "causeType" to cause.javaClass.name),
        ),
    )

    private fun logFailure(
        message: String,
        exception: LudiiOperationException,
    ) {
        System.err.println("$message: ${exception.message ?: exception.javaClass.name}")
        exception.printStackTrace(System.err)
    }
}
