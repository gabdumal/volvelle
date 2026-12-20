package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.DecisionOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RankOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import com.google.gson.JsonParser
import io.kotest.core.spec.style.FunSpec

class TestOfSimulationTrialContract :
    FunSpec({
        test("trial requests serialize configured agent participants and game selections") {
            val gson = gsonConfiguredForJsonRpc()
            val request = request()
            val json = gson.toJson(request)
            val requestObject = JsonParser.parseString(json).asJsonObject

            check(requestObject.getAsJsonArray("agents").size() == 2)
            check(
                requestObject
                    .getAsJsonArray("agents")[0]
                    .asJsonObject
                    .get("numberOfAgent")
                    .asLong == 1L,
            )
            check(
                requestObject
                    .getAsJsonArray("agents")[0]
                    .asJsonObject
                    .get("registeredAgentName")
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
            check(decoded.agents == listOf(AgentForTrial(1L, "Random"), AgentForTrial(2L, "Random")))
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
            check(decodedResult.numberOfWinningAgent == 2L)
            check(decodedResult.mappingsOfPlayersToAgentsAtCompletion == result.mappingsOfPlayersToAgentsAtCompletion)
            check(decodedResult.decisions.last() == DecisionOfAgent(3L, 3L, 1L, 2L))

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
                    getAsJsonObject("outcome").getAsJsonObject("result").remove("decisions")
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
    agents = listOf(AgentForTrial(1L, "Random"), AgentForTrial(2L, "Random")),
)

private fun result() =
    ResultOfLudiiTrial(
        terminationReason = TerminationReasonOfTrial.GAME_ENDED,
        numberOfWinningPlayer = 1L,
        numberOfWinningAgent = 2L,
        ranking = listOf(RankOfPlayer(1L, 1.0), RankOfPlayer(2L, 2.0)),
        rankingOfAgents = listOf(RankOfAgent(1L, 2.0), RankOfAgent(2L, 1.0)),
        endType = "normal",
        countOfSetupMoves = 0L,
        countOfPlayoutMoves = 4L,
        mappingsOfPlayersToAgentsAtInitialization =
            listOf(MappingOfPlayerToAgent(1L, 1L), MappingOfPlayerToAgent(2L, 2L)),
        mappingsOfPlayersToAgentsAtCompletion =
            listOf(MappingOfPlayerToAgent(1L, 2L), MappingOfPlayerToAgent(2L, 1L)),
        timingsOfAgents = listOf(TimingOfAgent(1L, 2L, 12L), TimingOfAgent(2L, 2L, 10L)),
        turnsOfPlayers = listOf(TurnsOfPlayer(1L, 2L), TurnsOfPlayer(2L, 2L)),
        decisions =
            listOf(
                DecisionOfAgent(0L, 0L, 1L, 1L),
                DecisionOfAgent(1L, 1L, 2L, 2L),
                DecisionOfAgent(2L, 2L, 2L, 1L),
                DecisionOfAgent(3L, 3L, 1L, 2L),
            ),
        durationInMilliseconds = 12L,
        serializedMoves = listOf("move-1", "move-2", "swap", "move-4"),
    )
