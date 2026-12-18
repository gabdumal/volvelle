package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionModeOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.google.gson.GsonBuilder
import org.eclipse.lsp4j.jsonrpc.Launcher
import java.io.InputStream
import java.io.PrintStream
import java.util.function.Consumer

/** Starts the persistent Content-Length framed JSON-RPC endpoint. */
object ServerOfRpc {
    /**
     * Captures the process protocol stream and redirects diagnostics before application
     * composition initializes any Ludii classes that might retain the original System.out.
     */
    fun redirectStandardOutputToStandardError(): PrintStream {
        val protocolOutput = System.out
        System.setOut(System.err)
        return protocolOutput
    }

    fun <T : Any> start(
        service: T,
        protocolOutput: PrintStream,
    ) = start(service, System.`in`, protocolOutput)

    /** Starts the same production launcher against explicit streams for transport integration tests. */
    internal fun <T : Any> start(
        service: T,
        protocolInput: InputStream,
        protocolOutput: PrintStream,
    ) {
        val launcher =
            Launcher.createIoLauncher(
                service,
                ServiceOfHost::class.java,
                protocolInput,
                protocolOutput,
                null,
                null,
                Consumer<GsonBuilder> { gsonBuilder -> configureJsonRpcGson(gsonBuilder) },
            )

        launcher.startListening().get()
    }

    /**
     * LSP4J's default EnumTypeAdapter serializes enums as integer ordinals and ignores
     * Gson's @SerializedName annotations. The Rust peers use stable string enum values,
     * so register the explicit wire representations after LSP4J's default adapters.
     */
    internal fun configureJsonRpcGson(gsonBuilder: GsonBuilder) {
        gsonBuilder.registerTypeAdapterFactory(RequiredJsonFieldsTypeAdapterFactory())
        gsonBuilder.registerTypeAdapter(
            KindOfOriginDefinitionInLudiiInspection::class.java,
            StringEnumTypeAdapter(
                KindOfOriginDefinitionInLudiiInspection::class.java,
                mapOf(
                    "defaultGame" to KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME,
                    "ruleset" to KindOfOriginDefinitionInLudiiInspection.RULESET,
                ),
            ).nullSafe(),
        )
        gsonBuilder.registerTypeAdapter(
            SelectionModeOfOriginDefinitionInLudiiInspection::class.java,
            StringEnumTypeAdapter(
                SelectionModeOfOriginDefinitionInLudiiInspection::class.java,
                mapOf(
                    "fixed" to SelectionModeOfOriginDefinitionInLudiiInspection.FIXED,
                    "variation" to SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION,
                ),
            ).nullSafe(),
        )
        gsonBuilder.registerTypeAdapter(
            TerminationReasonOfTrial::class.java,
            StringEnumTypeAdapter(
                TerminationReasonOfTrial::class.java,
                mapOf(
                    "gameEnded" to TerminationReasonOfTrial.GAME_ENDED,
                    "maxTurnLimitReached" to TerminationReasonOfTrial.MAX_TURN_LIMIT_REACHED,
                    "forceCancelled" to TerminationReasonOfTrial.FORCE_CANCELLED,
                    "executionFailure" to TerminationReasonOfTrial.EXECUTION_FAILURE,
                    "simulationStopped" to TerminationReasonOfTrial.SIMULATION_STOPPED,
                    "simulationCancelled" to TerminationReasonOfTrial.SIMULATION_CANCELLED,
                    "simulationFailed" to TerminationReasonOfTrial.SIMULATION_FAILED,
                ),
            ).nullSafe(),
        )
    }
}
