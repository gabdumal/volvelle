package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToProbeLudiiSimulation
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe

class IntegrationTestOfLudiiSimulationProbe :
    FunSpec({
        test("runs a real game through game.playout and repeats seeded AI and fallback traces") {
            val source =
                requireNotNull(javaClass.getResource("/games/Tic-Tac-Toe.lud")) {
                    "Tic-Tac-Toe fixture missing from service test resources."
                }.readText()

            val result =
                ProbeOfLudiiSimulation(LoaderOfLudiiGame()).probe(
                    RequestToProbeLudiiSimulation(
                        contentOfSource = source,
                        seed = 123456789L,
                        maxActions = 100,
                    ),
                )

            result.version shouldBe "1.3.14"
            result.nameOfGame shouldBe "Tic-Tac-Toe"
            result.countOfPlayers shouldBe 2
            result.gameIsAlternating shouldBe true
            result.gameIsSimultaneous shouldBe false
            result.trialOver shouldBe true
            result.countOfPlayoutMoves shouldNotBe 0
            result.countOfTrialMoves shouldBe result.countOfSetupMoves + result.countOfPlayoutMoves
            result.mappingsOfPlayersToAgentsAtInitialization shouldBe listOf(1, 2)
            result.moveTraceSerializationRoundTripMatches shouldBe true
            result.timingsOfAgents.map { it.slotOfAgent } shouldBe listOf(1, 2)
            result.timingsOfAgents.all { it.countOfDecisions > 0 } shouldBe true
            result.sameSeedInitialStateMatches shouldBe true
            result.differentSeedChangesInitialState shouldBe false
            result.numberOfWinningPlayer shouldNotBe null
            result.ranking.size shouldBe 3
            result.moveTrace.size shouldBe result.countOfTrialMoves
            result.compatibleAgents.map { it.name } shouldContain "utils.RandomAI"
            result.compatibleAgents.shouldNotBeEmpty()
            result.compatibleAgents.all {
                it.supportsGame == true &&
                    it.isAbstract == false &&
                    it.hasPublicNoArgumentConstructor == true
            } shouldBe
                true
            result.sameSeedReplayMatches shouldBe true
            result.differentSeedChangesTrace shouldBe true
            result.moveTraceSerializationRoundTripMatches shouldBe true
            result.uniformRandomFallbackReplayMatches shouldBe true
            result.differentSeedChangesFallbackTrace shouldBe true
            result.contextRngCanBeSeeded shouldBe true
            result.playoutRandomCanBeSeeded shouldBe true
            result.notes shouldContain
                "Each run creates a new Context, restores its SplitMix64 state from the supplied seed, and calls game.start(context)."
        }

        test("replays stochastic Ludii dice rules with the same seed") {
            val source =
                requireNotNull(javaClass.getResource("/games/Gavalata.lud")) {
                    "Gavalata fixture missing from service test resources."
                }.readText()

            val result =
                ProbeOfLudiiSimulation(LoaderOfLudiiGame()).probe(
                    RequestToProbeLudiiSimulation(
                        contentOfSource = source,
                        seed = 987654321L,
                        maxActions = 100,
                    ),
                )

            result.version shouldBe "1.3.14"
            result.nameOfGame shouldBe "Gavalata"
            result.gameIsStochastic shouldBe true
            result.sameSeedReplayMatches shouldBe true
            result.differentSeedChangesTrace shouldBe true
            result.moveTraceSerializationRoundTripMatches shouldBe true
            result.uniformRandomFallbackReplayMatches shouldBe true
            result.differentSeedChangesFallbackTrace shouldBe true
            result.countOfPlayoutMoves shouldNotBe 0
            result.sameSeedInitialStateMatches shouldBe true
        }

        test("replays randomized starting setup with the Context seed") {
            val source =
                requireNotNull(javaClass.getResource("/games/Minesweeper.lud")) {
                    "Minesweeper fixture missing from service test resources."
                }.readText()

            val result =
                ProbeOfLudiiSimulation(LoaderOfLudiiGame()).probe(
                    RequestToProbeLudiiSimulation(
                        contentOfSource = source,
                        seed = 192837465L,
                        maxActions = 100,
                    ),
                )

            result.nameOfGame shouldBe "Minesweeper"
            result.gameIsStochastic shouldBe true
            result.sameSeedInitialStateMatches shouldBe true
            result.differentSeedChangesInitialState shouldBe true
            result.sameSeedReplayMatches shouldBe true
            result.uniformRandomFallbackReplayMatches shouldBe true
        }

        test("plays simultaneous decisions with one seeded AI per active player") {
            val source =
                requireNotNull(javaClass.getResource("/games/Rock-Paper-Scissors.lud")) {
                    "Rock-Paper-Scissors fixture missing from service test resources."
                }.readText()

            val result =
                ProbeOfLudiiSimulation(LoaderOfLudiiGame()).probe(
                    RequestToProbeLudiiSimulation(
                        contentOfSource = source,
                        seed = 564738291L,
                        maxActions = 20,
                    ),
                )

            result.nameOfGame shouldBe "Rock-Paper-Scissors"
            result.gameIsAlternating shouldBe false
            result.gameIsSimultaneous shouldBe true
            result.classOfModel shouldBe "other.model.SimultaneousMove"
            result.countOfPlayers shouldBe 2
            result.sameSeedInitialStateMatches shouldBe true
            result.sameSeedReplayMatches shouldBe true
            result.differentSeedChangesTrace shouldBe true
            result.moveTraceSerializationRoundTripMatches shouldBe true
            result.uniformRandomFallbackReplayMatches shouldBe true
        }

        test("tracks agent identity when a swap rule changes player-to-agent mapping") {
            val source =
                requireNotNull(javaClass.getResource("/games/Broken Line.lud")) {
                    "Broken Line swap-rule fixture missing from service test resources."
                }.readText()

            val result =
                ProbeOfLudiiSimulation(LoaderOfLudiiGame()).probe(
                    RequestToProbeLudiiSimulation(
                        contentOfSource = source,
                        seed = 123456789L,
                        maxActions = 200,
                    ),
                )

            result.nameOfGame shouldBe "Broken Line"
            result.mappingsOfPlayersToAgentsAtInitialization shouldBe listOf(1, 2)
            result.mappingsOfPlayersToAgentsAtCompletion shouldBe listOf(2, 1)
            result.moveTrace.any { it.contains("Swap:") } shouldBe true
            result.trialOver shouldBe true
            result.ranking.size shouldBe 3
            result.numberOfWinningPlayer shouldBe 2
            result.ranking[1] shouldBe 2.0
            result.ranking[2] shouldBe 1.0
            result.moveTraceSerializationRoundTripMatches shouldBe true
        }

        test("requires an explicit seed for the discovery probe") {
            val source =
                requireNotNull(javaClass.getResource("/games/Tic-Tac-Toe.lud")).readText()

            val failure =
                runCatching {
                    ProbeOfLudiiSimulation(LoaderOfLudiiGame()).probe(
                        RequestToProbeLudiiSimulation(source, null),
                    )
                }.exceptionOrNull()

            failure shouldNotBe null
            failure?.message shouldBe "seed is required for the Phase 0 reproducibility probe."
        }
    })
