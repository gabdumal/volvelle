package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import com.google.gson.Gson
import io.kotest.core.spec.style.FunSpec

class TestOfContractOfSimulationTrial :
    FunSpec({
        test("trial request serializes the Rust noun-first field names") {
            val request =
                RequestToExecuteLudiiTrial(
                    idOfSimulation = "simulation-1",
                    idOfTrial = "trial-1",
                    numberOfTrial = 1,
                    expectedLudiiVersion = "1.3.14",
                    expectedJavaVersion = "25",
                    contentOfSource = "(game \"Chess\")",
                    settingsOfOptions = emptyList(),
                    seedOfGame = 11L,
                    seedOfPlayout = 12L,
                    maxTurnsPerPlayer = null,
                    rotateStartingPlayer = false,
                    mappingsOfPlayersToAgentsAtInitialization = listOf(MappingOfPlayerToAgent(1, 1)),
                    assignments =
                        listOf(
                            AgentForTrial(
                                numberOfPlayer = 1,
                                slotOfAgent = 1,
                                registeredAgentName = "Random",
                                configuration =
                                    ConfigurationOfAgentForTrial(
                                        maxSecondsPerMove = null,
                                        maxIterationsPerMove = null,
                                        maxSearchDepthPerMove = null,
                                        leniency = null,
                                    ),
                                seed = 13L,
                            ),
                        ),
                )
            val json = Gson().toJson(request)

            check(json.contains("\"numberOfPlayer\""))
            check(json.contains("\"slotOfAgent\""))
            check(!json.contains("\"playerNumber\""))
            check(!json.contains("\"agentSlot\""))
        }

        test("trial result serializes the Rust noun-first field names") {
            val response =
                ResponseOfLudiiTrialExecution(
                    outcome =
                        OutcomeOfLudiiTrialExecution(
                            status = "completed",
                            result =
                                ResultOfLudiiTrial(
                                    terminationReason = "gameEnded",
                                    numberOfWinningPlayer = 1,
                                    ranking = listOf(RankOfPlayer(1, 1.0)),
                                    endType = "normal",
                                    countOfSetupMoves = 0,
                                    countOfPlayoutMoves = 1,
                                    mappingsOfPlayersToAgentsAtInitialization = listOf(MappingOfPlayerToAgent(1, 1)),
                                    mappingsOfPlayersToAgentsAtCompletion = listOf(MappingOfPlayerToAgent(1, 1)),
                                    timingsOfAgents = listOf(TimingOfAgent(1, 1, 12L)),
                                    turnsOfPlayers = listOf(TurnsOfPlayer(1, 1)),
                                    durationInMilliseconds = 12L,
                                    versionOfMoveSerialization = 1,
                                    serializedMoves = listOf("move"),
                                ),
                        ),
                )
            val json = Gson().toJson(response)

            listOf(
                "numberOfWinningPlayer",
                "numberOfPlayer",
                "slotOfAgent",
                "totalThinkingTimeInMilliseconds",
                "mappingsOfPlayersToAgentsAtInitialization",
                "mappingsOfPlayersToAgentsAtCompletion",
                "turnsOfPlayers",
            ).forEach { field -> check(json.contains("\"$field\"")) }
            listOf(
                "winnerPlayerNumber",
                "playerNumber",
                "agentSlot",
                "totalThinkingTimeMilliseconds",
                "initialPlayerToAgent",
                "finalPlayerToAgent",
                "turnsByPlayer",
            ).forEach { field -> check(!json.contains("\"$field\"")) }
        }
    })
