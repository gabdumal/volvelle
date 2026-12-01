package com.gabdumal.volvelle.diagnostics

import com.gabdumal.volvelle.diagnostics.ludii.dto.DtoOfLimitsOfPlayer
import com.gabdumal.volvelle.diagnostics.ludii.dto.DtoOfLudiiAgentControlsProbe
import com.gabdumal.volvelle.diagnostics.ludii.dto.DtoOfLudiiCancellationProbe
import com.gabdumal.volvelle.diagnostics.ludii.dto.DtoOfLudiiClass
import com.gabdumal.volvelle.diagnostics.ludii.dto.DtoOfLudiiSimulationProbe
import com.gabdumal.volvelle.diagnostics.ludii.dto.DtoOfLudiiTimingOfAgent
import com.google.gson.Gson
import io.kotest.core.spec.style.FunSpec

class TestOfContractOfLudiiDiagnostics :
    FunSpec({
        test("diagnostic DTOs serialize noun-first player fields") {
            val gson = Gson()
            val limit =
                DtoOfLimitsOfPlayer(
                    numberOfPlayer = 1,
                    requestedMaxSeconds = 1.25,
                    observedMaxSeconds = 1.25,
                    observedMaxIterations = 17,
                    observedMaxSearchDepth = 9,
                )
            val limitJson = gson.toJson(limit)
            check(limitJson.contains("\"numberOfPlayer\""))
            check(!limitJson.contains("\"idOfPlayer\""))

            val cancellation =
                DtoOfLudiiCancellationProbe(
                    countOfActivePlayers = 1,
                    countOfAgentsStarted = 1,
                    agentsObservingInterrupt = listOf(1),
                    modelReadyAfterInterrupt = true,
                    modelRunningAfterInterrupt = false,
                    countOfTrialMovesBeforeInterrupt = 0,
                    countOfTrialMovesAfterInterrupt = 0,
                    trialWasUnchanged = true,
                    durationOfInterruptInMilliseconds = 1,
                    allActiveAgentsObservedInterrupt = true,
                )
            val controlsJson =
                gson.toJson(
                    DtoOfLudiiAgentControlsProbe(
                        version = "1.3.14",
                        nameOfGame = "Tic-Tac-Toe",
                        classOfModel = "other.model.AlternatingMove",
                        isAlternating = true,
                        isSimultaneous = false,
                        requestedMaxIterations = 17,
                        requestedMaxSearchDepth = 9,
                        limitsOfPlayers = listOf(limit),
                        limitsOfPlayersDuringPlayout = listOf(limit),
                        cancellation = cancellation,
                        notes = emptyList(),
                    ),
                )
            check(controlsJson.contains("\"limitsOfPlayers\""))
            check(controlsJson.contains("\"limitsOfPlayersDuringPlayout\""))
            check(!controlsJson.contains("\"playerLimits\""))
            check(!controlsJson.contains("\"playoutLimits\""))

            val simulationJson =
                gson.toJson(
                    DtoOfLudiiSimulationProbe(
                        version = "1.3.14",
                        nameOfGame = "Tic-Tac-Toe",
                        seed = 42,
                        maxActions = 100,
                        countOfPlayers = 2,
                        gameIsAlternating = true,
                        gameIsSimultaneous = false,
                        gameIsStochastic = false,
                        classOfModel = "other.model.AlternatingMove",
                        initialStateHash = 1,
                        countOfSetupMoves = 0,
                        countOfPlayoutMoves = 1,
                        countOfTrialMoves = 1,
                        mappingsOfPlayersToAgentsAtInitialization = listOf(1, 2),
                        mappingsOfPlayersToAgentsAtCompletion = listOf(1, 2),
                        durationOfPlayoutInMilliseconds = 1,
                        timingsOfAgents = listOf(DtoOfLudiiTimingOfAgent(1, 1, 1, 1.0)),
                        moveTraceSerializationRoundTripMatches = true,
                        serializedMoveTrace = listOf("move"),
                        trialOver = true,
                        numberOfWinningPlayer = 1,
                        endType = "normal",
                        ranking = listOf(0.0, 1.0, 2.0),
                        moveTrace = listOf("move"),
                        compatibleAgents = listOf(DtoOfLudiiClass("utils.RandomAI", true)),
                        sameSeedInitialStateMatches = true,
                        differentSeedChangesInitialState = false,
                        sameSeedReplayMatches = true,
                        differentSeedChangesTrace = true,
                        uniformRandomFallbackReplayMatches = true,
                        differentSeedChangesFallbackTrace = true,
                        contextRngCanBeSeeded = true,
                        playoutRandomCanBeSeeded = true,
                        notes = emptyList(),
                    ),
                )
            check(simulationJson.contains("\"numberOfWinningPlayer\""))
            check(!simulationJson.contains("\"winner\""))
        }
    })
