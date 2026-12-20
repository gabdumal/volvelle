package com.gabdumal.volvelle.transport.simulations.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields
import com.gabdumal.volvelle.transport.ServerOfRpc
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.google.gson.GsonBuilder
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import com.google.gson.TypeAdapter
import com.google.gson.annotations.JsonAdapter
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonWriter

/** One independently instantiated agent participant configured for a Trial. */
@RequiredJsonFields("numberOfAgent", "registeredAgentName")
data class AgentForTrial(
    val numberOfAgent: Long,
    val registeredAgentName: String,
)

/** The live role-to-participant mapping reported by Ludii for one game state. */
@RequiredJsonFields("numberOfPlayer", "numberOfAgent")
data class MappingOfPlayerToAgent(
    val numberOfPlayer: Long,
    val numberOfAgent: Long,
)

@RequiredJsonFields(
    "idOfSimulation",
    "idOfTrial",
    "numberOfTrial",
    "expectedLudiiVersion",
    "expectedJavaVersion",
    "contentOfSource",
    "selections",
    "agents",
)
data class RequestToExecuteLudiiTrial(
    val idOfSimulation: String,
    val idOfTrial: String,
    val numberOfTrial: Long,
    val expectedLudiiVersion: String,
    val expectedJavaVersion: String,
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
    val maxTurnsPerPlayer: Int?,
    val agents: List<AgentForTrial>,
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

@RequiredJsonFields("numberOfAgent", "rank")
data class RankOfAgent(
    val numberOfAgent: Long,
    val rank: Double,
)

@RequiredJsonFields("numberOfAgent", "countOfDecisions", "totalThinkingTimeInMilliseconds")
data class TimingOfAgent(
    val numberOfAgent: Long,
    val countOfDecisions: Long,
    val totalThinkingTimeInMilliseconds: Long,
)

@RequiredJsonFields("numberOfPlayer", "countOfTurns")
data class TurnsOfPlayer(
    val numberOfPlayer: Long,
    val countOfTurns: Long,
)

@RequiredJsonFields("decisionIndex", "moveIndex", "numberOfPlayer", "numberOfAgent")
data class DecisionOfAgent(
    val decisionIndex: Long,
    val moveIndex: Long,
    val numberOfPlayer: Long,
    val numberOfAgent: Long,
)

@RequiredJsonFields(
    "terminationReason",
    "ranking",
    "rankingOfAgents",
    "countOfSetupMoves",
    "countOfPlayoutMoves",
    "mappingsOfPlayersToAgentsAtInitialization",
    "mappingsOfPlayersToAgentsAtCompletion",
    "timingsOfAgents",
    "turnsOfPlayers",
    "decisions",
    "durationInMilliseconds",
    "serializedMoves",
)
data class ResultOfLudiiTrial(
    val terminationReason: TerminationReasonOfTrial,
    val numberOfWinningPlayer: Long?,
    val numberOfWinningAgent: Long?,
    val ranking: List<RankOfPlayer>,
    val rankingOfAgents: List<RankOfAgent>,
    val endType: String?,
    val countOfSetupMoves: Long,
    val countOfPlayoutMoves: Long,
    val mappingsOfPlayersToAgentsAtInitialization: List<MappingOfPlayerToAgent>,
    val mappingsOfPlayersToAgentsAtCompletion: List<MappingOfPlayerToAgent>,
    val timingsOfAgents: List<TimingOfAgent>,
    val turnsOfPlayers: List<TurnsOfPlayer>,
    val decisions: List<DecisionOfAgent>,
    val durationInMilliseconds: Long,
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
