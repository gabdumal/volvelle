package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfLudiiOperation
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfSourceMaterialization
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.service.validation.invalidRequest
import com.gabdumal.volvelle.service.validation.requireContentOfSource
import com.gabdumal.volvelle.transport.games.dto.GameDiagnostic
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import java.io.File

/** A bad candidate is returned as a normal compilation result; it never terminates the runtime. */
class HandlerOfGameCompilation(
    private val loader: LoaderOfLudiiGame,
    private val compiler: CompilerOfLudiiGame,
) {
    fun compile(request: RequestToCompileGame): ResponseOfLudiiGameCompilation =
        compileValidated(validateRequest(request))

    private fun validateRequest(request: RequestToCompileGame): RequestOfValidatedCompilation {
        val contentOfSource = requireContentOfSource(request.contentOfSource)
        val selections = request.selections
        val validationErrors =
            buildList {
                if (selections.any { it.nameOfOption.isBlank() || it.nameOfItem.isBlank() }) {
                    add("selections must not contain blank Option or Item names.")
                }
                if (selections.map(SelectionOfOption::nameOfOption).distinct().size != selections.size) {
                    add("selections must contain at most one Item for each Option.")
                }
            }

        if (validationErrors.isNotEmpty()) {
            throw invalidRequest(validationErrors.joinToString(" "))
        }

        return RequestOfValidatedCompilation(contentOfSource, selections)
    }

    private fun compileValidated(request: RequestOfValidatedCompilation): ResponseOfLudiiGameCompilation =
        try {
            loader.withMaterializedSource(request.contentOfSource) { fileOfSource ->
                compileCandidate(fileOfSource, request.selections)
            }
        } catch (exception: ExceptionOfSourceMaterialization) {
            failureOfSourceMaterialization(exception)
        }

    private fun compileCandidate(
        fileOfSource: File,
        selections: List<SelectionOfOption>,
    ): ResponseOfLudiiGameCompilation =
        try {
            val compiled =
                executeLudiiOperation("compile the requested configuration") {
                    compiler.compile(fileOfSource, selections)
                }
            ResponseOfLudiiGameCompilation(
                successOfCompilation = compiled.diagnostics.isEmpty(),
                diagnostics = compiled.diagnostics,
            )
        } catch (exception: ExceptionOfLudiiOperation) {
            logCompilationFailure(selections, exception)
            failureOfCompilation(exception)
        }

    private fun failureOfCompilation(exception: ExceptionOfLudiiOperation) =
        ResponseOfLudiiGameCompilation(
            successOfCompilation = false,
            diagnostics =
                listOf(
                    GameDiagnostic(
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

    private fun failureOfSourceMaterialization(exception: ExceptionOfSourceMaterialization) =
        ResponseOfLudiiGameCompilation(
            successOfCompilation = false,
            diagnostics =
                listOf(
                    GameDiagnostic(
                        code = "SOURCE_MATERIALIZATION_FAILED",
                        message = "The .lud source could not be prepared for compilation.",
                        details = exception.cause?.javaClass?.name,
                    ),
                ),
        )

    private fun logCompilationFailure(
        selections: List<SelectionOfOption>,
        exception: ExceptionOfLudiiOperation,
    ) {
        System.err.println(
            "Ludii candidate compilation failed for ${selections.joinToString()}: " +
                (exception.message ?: exception.javaClass.name),
        )
        exception.printStackTrace(System.err)
    }

    private data class RequestOfValidatedCompilation(
        val contentOfSource: String,
        val selections: List<SelectionOfOption>,
    )
}
