package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfLudiiOperation
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfSourceMaterialization
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.transport.games.dto.DtoOfCompilationOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfDiagnosticOfGame
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import org.eclipse.lsp4j.jsonrpc.ResponseErrorException
import org.eclipse.lsp4j.jsonrpc.messages.ResponseError
import org.eclipse.lsp4j.jsonrpc.messages.ResponseErrorCode
import java.io.File

/** A bad candidate is returned as a normal compilation result; it never kills the sidecar. */
class HandlerOfCompilationOfGame(
    private val loader: LoaderOfLudiiGame,
    private val compiler: CompilerOfLudiiGame,
) {
    fun compile(request: RequestToCompileGame): DtoOfCompilationOfGame = compileValidated(validateRequest(request))

    private fun validateRequest(request: RequestToCompileGame): RequestOfValidatedCompilation {
        val contentOfSource =
            request.contentOfSource
                ?.takeIf(String::isNotBlank)
                ?: throw errorOfInvalidRequest("contentOfSource is required and must contain a .lud description.")
        val optionsOfRequest = request.settingsOfOptions.orEmpty().toList()
        val validationErrors =
            buildList {
                if (optionsOfRequest.any(String::isBlank)) {
                    add("settingsOfOptions must not contain blank selections.")
                }
                if (optionsOfRequest.size != optionsOfRequest.distinct().size) {
                    add("settingsOfOptions must not contain duplicate selections.")
                }
            }

        if (validationErrors.isNotEmpty()) {
            throw errorOfInvalidRequest(validationErrors.joinToString(" "))
        }

        return RequestOfValidatedCompilation(contentOfSource, optionsOfRequest)
    }

    private fun compileValidated(request: RequestOfValidatedCompilation): DtoOfCompilationOfGame =
        try {
            loader.withMaterializedSource(request.contentOfSource) { fileOfSource ->
                compileCandidate(fileOfSource, request.settingsOfOptions)
            }
        } catch (exception: ExceptionOfSourceMaterialization) {
            failureOfSourceMaterialization(request.settingsOfOptions, exception)
        }

    private fun compileCandidate(
        fileOfSource: File,
        optionsOfRequest: List<String>,
    ): DtoOfCompilationOfGame =
        try {
            val compiled =
                executeLudiiOperation("compile the requested configuration") {
                    compiler.compile(fileOfSource, optionsOfRequest)
                }
            DtoOfCompilationOfGame(
                successOfCompilation = compiled.diagnostics.isEmpty(),
                optionsOfRequest = optionsOfRequest,
                optionsInEffect = compiled.optionsInEffect,
                metadataOfGame = compiled.metadataOfGame,
                diagnostics = compiled.diagnostics,
            )
        } catch (exception: ExceptionOfLudiiOperation) {
            logCompilationFailure(optionsOfRequest, exception)
            failureOfCompilation(optionsOfRequest, exception)
        }

    private fun failureOfCompilation(
        optionsOfRequest: List<String>,
        exception: ExceptionOfLudiiOperation,
    ) = DtoOfCompilationOfGame(
        successOfCompilation = false,
        optionsOfRequest = optionsOfRequest,
        optionsInEffect = emptyList(),
        metadataOfGame = null,
        diagnostics =
            listOf(
                DtoOfDiagnosticOfGame(
                    code = "GAME_COMPILATION_FAILED",
                    message =
                        exception.message
                            ?: "Ludii could not compile the requested configuration.",
                    details =
                        listOfNotNull(exception.javaClass.name, exception.message)
                            .joinToString(": "),
                ),
            ),
    )

    private fun failureOfSourceMaterialization(
        optionsOfRequest: List<String>,
        exception: ExceptionOfSourceMaterialization,
    ) = DtoOfCompilationOfGame(
        successOfCompilation = false,
        optionsOfRequest = optionsOfRequest,
        optionsInEffect = emptyList(),
        metadataOfGame = null,
        diagnostics =
            listOf(
                DtoOfDiagnosticOfGame(
                    code = "SOURCE_MATERIALIZATION_FAILED",
                    message = "The .lud source could not be prepared for compilation.",
                    details = exception.cause?.javaClass?.name,
                ),
            ),
    )

    private fun errorOfInvalidRequest(message: String) =
        ResponseErrorException(
            ResponseError(ResponseErrorCode.InvalidParams, message, mapOf("code" to "INVALID_REQUEST")),
        )

    private fun logCompilationFailure(
        settingsOfOptions: List<String>,
        exception: ExceptionOfLudiiOperation,
    ) {
        System.err.println(
            "Ludii candidate compilation failed for ${settingsOfOptions.joinToString(prefix = "[", postfix = "]")}: " +
                (exception.message ?: exception.javaClass.name),
        )
        exception.printStackTrace(System.err)
    }

    private data class RequestOfValidatedCompilation(
        val contentOfSource: String,
        val settingsOfOptions: List<String>,
    )
}
