package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfLudiiOperation
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfSourceMaterialization
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.service.validation.invalidRequest
import com.gabdumal.volvelle.service.validation.requireContentOfSource
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameDiagnostic
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import java.io.File

/** A bad candidate is returned as a normal compilation result; it never kills the sidecar. */
class HandlerOfGameCompilation(
    private val loader: LoaderOfLudiiGame,
    private val compiler: CompilerOfLudiiGame,
) {
    fun compile(request: RequestToCompileGame): ResponseOfLudiiGameCompilation =
        compileValidated(validateRequest(request))

    private fun validateRequest(request: RequestToCompileGame): RequestOfValidatedCompilation {
        val contentOfSource = requireContentOfSource(request.contentOfSource)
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
            throw invalidRequest(validationErrors.joinToString(" "))
        }

        return RequestOfValidatedCompilation(contentOfSource, optionsOfRequest)
    }

    private fun compileValidated(request: RequestOfValidatedCompilation): ResponseOfLudiiGameCompilation =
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
    ): ResponseOfLudiiGameCompilation =
        try {
            val compiled =
                executeLudiiOperation("compile the requested configuration") {
                    compiler.compile(fileOfSource, optionsOfRequest)
                }
            ResponseOfLudiiGameCompilation(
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
    ) = ResponseOfLudiiGameCompilation(
        successOfCompilation = false,
        optionsOfRequest = optionsOfRequest,
        optionsInEffect = emptyList(),
        metadataOfGame = null,
        diagnostics =
            listOf(
                DtoOfGameDiagnostic(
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
    ) = ResponseOfLudiiGameCompilation(
        successOfCompilation = false,
        optionsOfRequest = optionsOfRequest,
        optionsInEffect = emptyList(),
        metadataOfGame = null,
        diagnostics =
            listOf(
                DtoOfGameDiagnostic(
                    code = "SOURCE_MATERIALIZATION_FAILED",
                    message = "The .lud source could not be prepared for compilation.",
                    details = exception.cause?.javaClass?.name,
                ),
            ),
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
