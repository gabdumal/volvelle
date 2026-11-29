package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.LudiiGameCompiler
import com.gabdumal.volvelle.service.ludii.loading.LudiiGameLoader
import com.gabdumal.volvelle.service.ludii.loading.LudiiOperationException
import com.gabdumal.volvelle.service.ludii.loading.SourceMaterializationException
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.transport.games.dto.CompileGameRequest
import com.gabdumal.volvelle.transport.games.dto.GameCompilationDto
import com.gabdumal.volvelle.transport.games.dto.GameDiagnosticDto
import org.eclipse.lsp4j.jsonrpc.ResponseErrorException
import org.eclipse.lsp4j.jsonrpc.messages.ResponseError
import org.eclipse.lsp4j.jsonrpc.messages.ResponseErrorCode
import java.io.File

/** A bad candidate is returned as a normal compilation result; it never kills the sidecar. */
class GameCompilationHandler(
    private val loader: LudiiGameLoader,
    private val compiler: LudiiGameCompiler,
) {
    fun compile(request: CompileGameRequest): GameCompilationDto = compileValidated(validateRequest(request))

    private fun validateRequest(request: CompileGameRequest): ValidatedCompilationRequest {
        val sourceContent =
            request.sourceContent
                ?.takeIf(String::isNotBlank)
                ?: throw invalidRequest("sourceContent is required and must contain a .lud description.")
        val requestedOptions = request.optionSettings.orEmpty().toList()
        val validationErrors =
            buildList {
                if (requestedOptions.any(String::isBlank)) {
                    add("optionSettings must not contain blank selections.")
                }
                if (requestedOptions.size != requestedOptions.distinct().size) {
                    add("optionSettings must not contain duplicate selections.")
                }
            }

        if (validationErrors.isNotEmpty()) {
            throw invalidRequest(validationErrors.joinToString(" "))
        }

        return ValidatedCompilationRequest(sourceContent, requestedOptions)
    }

    private fun compileValidated(request: ValidatedCompilationRequest): GameCompilationDto =
        try {
            loader.withMaterializedSource(request.sourceContent) { sourceFile ->
                compileCandidate(sourceFile, request.optionSettings)
            }
        } catch (exception: SourceMaterializationException) {
            sourceMaterializationFailure(request.optionSettings, exception)
        }

    private fun compileCandidate(
        sourceFile: File,
        requestedOptions: List<String>,
    ): GameCompilationDto =
        try {
            val compiled =
                executeLudiiOperation("compile the requested configuration") {
                    compiler.compile(sourceFile, requestedOptions)
                }
            GameCompilationDto(
                successful = compiled.diagnostics.isEmpty(),
                requestedOptions = requestedOptions,
                effectiveOptions = compiled.effectiveOptions,
                gameMetadata = compiled.metadata,
                diagnostics = compiled.diagnostics,
            )
        } catch (exception: LudiiOperationException) {
            logCompilationFailure(requestedOptions, exception)
            compilationFailure(requestedOptions, exception)
        }

    private fun compilationFailure(
        requestedOptions: List<String>,
        exception: LudiiOperationException,
    ) = GameCompilationDto(
        successful = false,
        requestedOptions = requestedOptions,
        effectiveOptions = emptyList(),
        gameMetadata = null,
        diagnostics =
            listOf(
                GameDiagnosticDto(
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

    private fun sourceMaterializationFailure(
        requestedOptions: List<String>,
        exception: SourceMaterializationException,
    ) = GameCompilationDto(
        successful = false,
        requestedOptions = requestedOptions,
        effectiveOptions = emptyList(),
        gameMetadata = null,
        diagnostics =
            listOf(
                GameDiagnosticDto(
                    code = "SOURCE_MATERIALIZATION_FAILED",
                    message = "The .lud source could not be prepared for compilation.",
                    details = exception.cause?.javaClass?.name,
                ),
            ),
    )

    private fun invalidRequest(message: String) =
        ResponseErrorException(
            ResponseError(ResponseErrorCode.InvalidParams, message, mapOf("code" to "INVALID_REQUEST")),
        )

    private fun logCompilationFailure(
        optionSettings: List<String>,
        exception: LudiiOperationException,
    ) {
        System.err.println(
            "Ludii candidate compilation failed for ${optionSettings.joinToString(prefix = "[", postfix = "]")}: " +
                (exception.message ?: exception.javaClass.name),
        )
        exception.printStackTrace(System.err)
    }

    private data class ValidatedCompilationRequest(
        val sourceContent: String,
        val optionSettings: List<String>,
    )
}
