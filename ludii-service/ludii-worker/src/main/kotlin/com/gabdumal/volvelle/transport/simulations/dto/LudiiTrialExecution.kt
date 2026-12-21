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

/** One independently instantiated participant configured for a trial. */
@RequiredJsonFields("numberOfParticipant", "registeredAgentStrategyName")
data class ParticipantForTrial(
    val numberOfParticipant: Long,
    val registeredAgentStrategyName: String,
)

/** The live role-to-participant mapping reported by Ludii for one game state. */
@RequiredJsonFields("numberOfPlayer", "numberOfParticipant")
data class MappingOfPlayerToParticipant(
    val numberOfPlayer: Long,
    val numberOfParticipant: Long,
)

@RequiredJsonFields(
    "idOfSimulation",
    "idOfTrial",
    "numberOfTrial",
    "expectedLudiiVersion",
    "expectedJavaVersion",
    "contentOfSource",
    "selections",
    "participants",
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
    val participants: List<ParticipantForTrial>,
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

@RequiredJsonFields("numberOfParticipant", "rank")
data class RankOfParticipant(
    val numberOfParticipant: Long,
    val rank: Double,
)

@RequiredJsonFields("numberOfParticipant", "countOfDecisions", "totalThinkingTimeInMilliseconds")
data class TimingOfParticipant(
    val numberOfParticipant: Long,
    val countOfDecisions: Long,
    val totalThinkingTimeInMilliseconds: Long,
)

@RequiredJsonFields("numberOfPlayer", "countOfTurns")
data class TurnsOfPlayer(
    val numberOfPlayer: Long,
    val countOfTurns: Long,
)

@RequiredJsonFields("decisionIndex", "moveIndex", "numberOfPlayer", "numberOfParticipant")
data class DecisionOfParticipant(
    val decisionIndex: Long,
    val moveIndex: Long,
    val numberOfPlayer: Long,
    val numberOfParticipant: Long,
)

@RequiredJsonFields(
    "terminationReason",
    "ranking",
    "rankingOfParticipants",
    "countOfSetupMoves",
    "countOfPlayoutMoves",
    "mappingsOfPlayersToParticipantsAtInitialization",
    "mappingsOfPlayersToParticipantsAtCompletion",
    "timingsOfParticipants",
    "turnsOfPlayers",
    "decisionsOfParticipants",
    "durationInMilliseconds",
    "serializedMoves",
)
data class ResultOfLudiiTrial(
    val terminationReason: TerminationReasonOfTrial,
    val numberOfWinningPlayer: Long?,
    val numberOfWinningParticipant: Long?,
    val ranking: List<RankOfPlayer>,
    val rankingOfParticipants: List<RankOfParticipant>,
    val endType: String?,
    val countOfSetupMoves: Long,
    val countOfPlayoutMoves: Long,
    val mappingsOfPlayersToParticipantsAtInitialization: List<MappingOfPlayerToParticipant>,
    val mappingsOfPlayersToParticipantsAtCompletion: List<MappingOfPlayerToParticipant>,
    val timingsOfParticipants: List<TimingOfParticipant>,
    val turnsOfPlayers: List<TurnsOfPlayer>,
    val decisionsOfParticipants: List<DecisionOfParticipant>,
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
