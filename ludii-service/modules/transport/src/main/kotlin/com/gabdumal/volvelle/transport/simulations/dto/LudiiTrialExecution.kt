package com.gabdumal.volvelle.transport.simulations.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields
import com.gabdumal.volvelle.transport.ServerOfRpc
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.google.gson.GsonBuilder
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import com.google.gson.TypeAdapter
import com.google.gson.annotations.JsonAdapter
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonWriter

/** One-Trial JSON contract. Long represents every Rust u32 value and the supported non-negative i64 range. */
@RequiredJsonFields("parameters")
data class ConfigurationOfAgentForTrial(
    val maxSecondsPerMove: Double?,
    val maxIterationsPerMove: Long?,
    val maxSearchDepthPerMove: Long?,
    val leniency: Double?,
    val parameters: JsonElement,
)

@RequiredJsonFields("numberOfPlayer", "slotOfAgent", "registeredAgentName", "configuration", "seed")
data class AgentForTrial(
    val numberOfPlayer: Long,
    val slotOfAgent: Long,
    val registeredAgentName: String,
    val configuration: ConfigurationOfAgentForTrial,
    /** Reserved child seed for future explicitly seed-aware agent adapters. */
    val seed: Long,
)

@RequiredJsonFields("numberOfPlayer", "slotOfAgent")
data class MappingOfPlayerToAgent(
    val numberOfPlayer: Long,
    val slotOfAgent: Long,
)

@RequiredJsonFields(
    "idOfSimulation",
    "idOfTrial",
    "numberOfTrial",
    "expectedLudiiVersion",
    "expectedJavaVersion",
    "contentOfSource",
    "selections",
    "seedOfGame",
    "seedOfPlayout",
    "mappingsOfPlayersToAgentsAtInitialization",
    "assignments",
)
data class RequestToExecuteLudiiTrial(
    val idOfSimulation: String,
    val idOfTrial: String,
    val numberOfTrial: Long,
    val expectedLudiiVersion: String,
    val expectedJavaVersion: String,
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
    val seedOfGame: Long,
    val seedOfPlayout: Long,
    val maxTurnsPerPlayer: Long?,
    val mappingsOfPlayersToAgentsAtInitialization: List<MappingOfPlayerToAgent>,
    val assignments: List<AgentForTrial>,
)

enum class TerminationReasonOfTrial {
    @com.google.gson.annotations.SerializedName("gameEnded")
    GAME_ENDED,

    @com.google.gson.annotations.SerializedName("maxTurnLimitReached")
    MAX_TURN_LIMIT_REACHED,

    @com.google.gson.annotations.SerializedName("forceCancelled")
    FORCE_CANCELLED,

    @com.google.gson.annotations.SerializedName("executionFailure")
    EXECUTION_FAILURE,

    @com.google.gson.annotations.SerializedName("simulationStopped")
    SIMULATION_STOPPED,

    @com.google.gson.annotations.SerializedName("simulationCancelled")
    SIMULATION_CANCELLED,

    @com.google.gson.annotations.SerializedName("simulationFailed")
    SIMULATION_FAILED,
}

@RequiredJsonFields("numberOfPlayer", "rank")
data class RankOfPlayer(
    val numberOfPlayer: Long,
    val rank: Double,
)

@RequiredJsonFields("slotOfAgent", "countOfDecisions", "totalThinkingTimeInMilliseconds")
data class TimingOfAgent(
    val slotOfAgent: Long,
    val countOfDecisions: Long,
    val totalThinkingTimeInMilliseconds: Long,
)

@RequiredJsonFields("numberOfPlayer", "countOfTurns")
data class TurnsOfPlayer(
    val numberOfPlayer: Long,
    val countOfTurns: Long,
)

@RequiredJsonFields(
    "terminationReason",
    "ranking",
    "countOfSetupMoves",
    "countOfPlayoutMoves",
    "mappingsOfPlayersToAgentsAtInitialization",
    "mappingsOfPlayersToAgentsAtCompletion",
    "timingsOfAgents",
    "turnsOfPlayers",
    "durationInMilliseconds",
    "versionOfMoveSerialization",
    "serializedMoves",
)
data class ResultOfLudiiTrial(
    val terminationReason: TerminationReasonOfTrial,
    val numberOfWinningPlayer: Long?,
    val ranking: List<RankOfPlayer>,
    val endType: String?,
    val countOfSetupMoves: Long,
    val countOfPlayoutMoves: Long,
    val mappingsOfPlayersToAgentsAtInitialization: List<MappingOfPlayerToAgent>,
    val mappingsOfPlayersToAgentsAtCompletion: List<MappingOfPlayerToAgent>,
    val timingsOfAgents: List<TimingOfAgent>,
    val turnsOfPlayers: List<TurnsOfPlayer>,
    val durationInMilliseconds: Long,
    val versionOfMoveSerialization: Long,
    val serializedMoves: List<String>,
)

/** The sealed Kotlin model mirrors Rust's Serde internally-tagged enum exactly. */
@JsonAdapter(OutcomeOfLudiiTrialExecution.Adapter::class)
sealed interface OutcomeOfLudiiTrialExecution {
    data class Completed(
        val result: ResultOfLudiiTrial,
    ) : OutcomeOfLudiiTrialExecution

    data class Truncated(
        val result: ResultOfLudiiTrial,
    ) : OutcomeOfLudiiTrialExecution

    data class Failed(
        val messageOfFailure: String,
    ) : OutcomeOfLudiiTrialExecution

    class Adapter : TypeAdapter<OutcomeOfLudiiTrialExecution>() {
        private val gson =
            GsonBuilder()
                .apply { ServerOfRpc.configureJsonRpcGson(this) }
                .create()

        override fun write(
            output: JsonWriter,
            value: OutcomeOfLudiiTrialExecution,
        ) {
            val json = JsonObject()
            when (value) {
                is Completed -> {
                    json.addProperty("status", "completed")
                    json.add("result", gson.toJsonTree(value.result))
                }
                is Truncated -> {
                    json.addProperty("status", "truncated")
                    json.add("result", gson.toJsonTree(value.result))
                }
                is Failed -> {
                    json.addProperty("status", "failed")
                    json.addProperty("messageOfFailure", value.messageOfFailure)
                }
            }
            gson.toJson(json, output)
        }

        override fun read(input: JsonReader): OutcomeOfLudiiTrialExecution {
            val json = JsonParser.parseReader(input).asJsonObject
            return when (json.get("status")?.asString) {
                "completed" -> {
                    requireKeys(json, setOf("status", "result"))
                    Completed(requireNotNull(gson.fromJson(json.get("result"), ResultOfLudiiTrial::class.java)))
                }
                "truncated" -> {
                    requireKeys(json, setOf("status", "result"))
                    Truncated(requireNotNull(gson.fromJson(json.get("result"), ResultOfLudiiTrial::class.java)))
                }
                "failed" -> {
                    requireKeys(json, setOf("status", "messageOfFailure"))
                    Failed(
                        json.get("messageOfFailure")?.takeUnless { it.isJsonNull }?.asString
                            ?: throw JsonParseException("messageOfFailure is required for a failed trial."),
                    )
                }
                else -> throw JsonParseException("Unknown Ludii trial execution status.")
            }
        }

        private fun requireKeys(
            json: JsonObject,
            expected: Set<String>,
        ) {
            if (json.keySet() != expected) {
                throw JsonParseException("The trial outcome does not match its status-specific shape.")
            }
        }
    }
}

@RequiredJsonFields("outcome")
data class ResponseOfLudiiTrialExecution(
    val outcome: OutcomeOfLudiiTrialExecution,
)
