package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.DecisionOfParticipant
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToParticipant
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.ParticipantForTrial
import com.gabdumal.volvelle.transport.simulations.dto.RankOfParticipant
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfParticipant
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import com.google.gson.JsonParser
import io.kotest.core.spec.style.FunSpec

class TestOfSimulationTrialContract :
    FunSpec({
        test("trial requests serialize configured participants and game selections") {
            val gson = gsonConfiguredForJsonRpc()
            val request = request()
            val json = gson.toJson(request)
            val requestObject = JsonParser.parseString(json).asJsonObject

            check(requestObject.getAsJsonArray("participants").size() == 2)
            check(
                requestObject
                    .getAsJsonArray("participants")[0]
                    .asJsonObject
                    .get("numberOfParticipant")
                    .asLong == 1L,
            )
            check(
                requestObject
                    .getAsJsonArray("participants")[0]
                    .asJsonObject
                    .get("registeredAgentStrategyName")
                    .asString == "Random",
            )
            check(
                requestObject
                    .getAsJsonArray("selections")
                    .single()
                    .asJsonObject
                    .get("nameOfItem")
                    .asString == "5x5",
            )

            val decoded = gson.fromJson(json, RequestToExecuteLudiiTrial::class.java)
            check(decoded.maxTurnsPerPlayer == null)
            check(decoded.selections.single() == SelectionOfOption("Board Size", "5x5"))
            check(
                decoded.participants ==
                    listOf(ParticipantForTrial(1L, "Random"), ParticipantForTrial(2L, "Random")),
            )
        }

        test("trial results preserve role outcomes, participant outcomes, and decision attribution") {
            val result = result()
            val response = ResponseOfLudiiTrialExecution(OutcomeOfLudiiTrialExecution.Completed(result))
            val gson = gsonConfiguredForJsonRpc()
            val json = gson.toJson(response)
            val outcomeObject = JsonParser.parseString(json).asJsonObject.getAsJsonObject("outcome")

            check(outcomeObject.get("status").asString == "completed")
            val decoded = gson.fromJson(json, ResponseOfLudiiTrialExecution::class.java)
            val decodedResult = (decoded.outcome as OutcomeOfLudiiTrialExecution.Completed).result
            check(decodedResult.numberOfWinningPlayer == 1L)
            check(decodedResult.numberOfWinningParticipant == 2L)
            check(
                decodedResult.mappingsOfPlayersToParticipantsAtCompletion ==
                    result.mappingsOfPlayersToParticipantsAtCompletion,
            )
            check(decodedResult.decisionsOfParticipants.last() == DecisionOfParticipant(3L, 3L, 1L, 2L))

            val truncatedJson =
                gson.toJson(ResponseOfLudiiTrialExecution(OutcomeOfLudiiTrialExecution.Truncated(result)))
            check(
                gson.fromJson(truncatedJson, ResponseOfLudiiTrialExecution::class.java).outcome is
                    OutcomeOfLudiiTrialExecution.Truncated,
            )
        }

        test("trial outcomes retain required fields and the failed-result shape") {
            val gson = gsonConfiguredForJsonRpc()
            val responseJson =
                gson.toJson(ResponseOfLudiiTrialExecution(OutcomeOfLudiiTrialExecution.Completed(result())))
            val missingRequiredResultField =
                JsonParser.parseString(responseJson).asJsonObject.apply {
                    getAsJsonObject("outcome").getAsJsonObject("result").remove("decisionsOfParticipants")
                }
            check(
                runCatching {
                    gson.fromJson(missingRequiredResultField, ResponseOfLudiiTrialExecution::class.java)
                }.isFailure,
            )

            val failedJson =
                gson.toJson(ResponseOfLudiiTrialExecution(OutcomeOfLudiiTrialExecution.Failed("agent failed")))
            val failedOutcome = JsonParser.parseString(failedJson).asJsonObject.getAsJsonObject("outcome")
            check(failedOutcome.get("status").asString == "failed")
            check(failedOutcome.get("messageOfFailure").asString == "agent failed")
        }
    })

private fun request(
    numberOfTrial: Long = 4_294_967_295L,
    maxTurnsPerPlayer: Int? = null,
) = RequestToExecuteLudiiTrial(
    idOfSimulation = "simulation-1",
    idOfTrial = "trial-1",
    numberOfTrial = numberOfTrial,
    expectedLudiiVersion = "1.3.14",
    expectedJavaVersion = "25",
    contentOfSource = "(game \"Chess\")",
    selections = listOf(SelectionOfOption("Board Size", "5x5")),
    maxTurnsPerPlayer = maxTurnsPerPlayer,
    participants = listOf(ParticipantForTrial(1L, "Random"), ParticipantForTrial(2L, "Random")),
)

private fun result() =
    ResultOfLudiiTrial(
        terminationReason = TerminationReasonOfTrial.GAME_ENDED,
        numberOfWinningPlayer = 1L,
        numberOfWinningParticipant = 2L,
        ranking = listOf(RankOfPlayer(1L, 1.0), RankOfPlayer(2L, 2.0)),
        rankingOfParticipants = listOf(RankOfParticipant(1L, 2.0), RankOfParticipant(2L, 1.0)),
        endType = "normal",
        countOfSetupMoves = 0L,
        countOfPlayoutMoves = 4L,
        mappingsOfPlayersToParticipantsAtInitialization =
            listOf(MappingOfPlayerToParticipant(1L, 1L), MappingOfPlayerToParticipant(2L, 2L)),
        mappingsOfPlayersToParticipantsAtCompletion =
            listOf(MappingOfPlayerToParticipant(1L, 2L), MappingOfPlayerToParticipant(2L, 1L)),
        timingsOfParticipants =
            listOf(
                TimingOfParticipant(1L, 2L, 12L),
                TimingOfParticipant(2L, 2L, 10L),
            ),
        turnsOfPlayers = listOf(TurnsOfPlayer(1L, 2L), TurnsOfPlayer(2L, 2L)),
        decisionsOfParticipants =
            listOf(
                DecisionOfParticipant(0L, 0L, 1L, 1L),
                DecisionOfParticipant(1L, 1L, 2L, 2L),
                DecisionOfParticipant(2L, 2L, 2L, 1L),
                DecisionOfParticipant(3L, 3L, 1L, 2L),
            ),
        durationInMilliseconds = 12L,
        serializedMoves = listOf("move-1", "move-2", "swap", "move-4"),
    )
