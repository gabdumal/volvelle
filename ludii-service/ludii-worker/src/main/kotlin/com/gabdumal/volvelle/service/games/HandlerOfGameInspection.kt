package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfLudiiOperation
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfSourceMaterialization
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.service.validation.requireContentOfSource
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import org.eclipse.lsp4j.jsonrpc.ResponseErrorException
import org.eclipse.lsp4j.jsonrpc.messages.ResponseError
import org.eclipse.lsp4j.jsonrpc.messages.ResponseErrorCode

class HandlerOfGameInspection(
    private val loader: LoaderOfLudiiGame,
    private val inspector: InspectorOfLudiiGame,
) {
    fun inspect(request: RequestToInspectGame): ResponseOfLudiiGameInspection =
        inspectSource(requireContentOfSource(request.contentOfSource))

    private fun inspectSource(contentOfSource: String): ResponseOfLudiiGameInspection =
        try {
            loader.withMaterializedSource(contentOfSource) { fileOfSource ->
                executeLudiiOperation("inspect the game") {
                    val game = loader.loadDefault(fileOfSource)
                    inspector.inspect(game)
                }
            }
        } catch (exception: ExceptionOfSourceMaterialization) {
            throw errorFromService(
                code = "SOURCE_MATERIALIZATION_FAILED",
                message = "The .lud source could not be prepared for inspection.",
                cause = exception,
            )
        } catch (exception: ExceptionOfLudiiOperation) {
            logFailure("Game inspection failed", exception)
            throw errorFromService(
                code = "GAME_LOAD_FAILED",
                message = "Ludii could not load the supplied game description.",
                cause = exception,
            )
        }

    private fun errorFromService(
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
        exception: ExceptionOfLudiiOperation,
    ) {
        System.err.println("$message: ${exception.message ?: exception.javaClass.name}")
        exception.printStackTrace(System.err)
    }
}
