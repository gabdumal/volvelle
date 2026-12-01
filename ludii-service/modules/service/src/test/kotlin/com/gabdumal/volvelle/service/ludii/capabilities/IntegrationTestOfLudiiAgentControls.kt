package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToProbeLudiiSimulation
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe

class IntegrationTestOfLudiiAgentControls :
    FunSpec({
        test("Model.startNewStep forwards time, iteration, and depth limits for alternating games") {
            val source = requireNotNull(javaClass.getResource("/games/Tic-Tac-Toe.lud")).readText()
            val result =
                ProbeOfLudiiAgentControls(LoaderOfLudiiGame()).probe(
                    RequestToProbeLudiiSimulation(source, 12345L),
                )
            val activeLimit = result.limitsOfPlayers.first { it.numberOfPlayer == 1 }

            result.isAlternating shouldBe true
            activeLimit.requestedMaxSeconds shouldBe 1.25
            activeLimit.observedMaxSeconds shouldBe 1.25
            activeLimit.observedMaxIterations shouldBe 17
            activeLimit.observedMaxSearchDepth shouldBe 9
            result.limitsOfPlayersDuringPlayout.first { it.numberOfPlayer == 1 }.observedMaxIterations shouldBe -1
            result.limitsOfPlayersDuringPlayout.first { it.numberOfPlayer == 1 }.observedMaxSearchDepth shouldBe -1
            result.limitsOfPlayersDuringPlayout.first { it.numberOfPlayer == 1 }.observedMaxSeconds shouldBe 2.5
            result.cancellation.countOfActivePlayers shouldBe 1
            result.cancellation.allActiveAgentsObservedInterrupt shouldBe true
            result.cancellation.trialWasUnchanged shouldBe true
        }

        test("Model forwards per-player limits and cooperatively interrupts simultaneous agents") {
            val source = requireNotNull(javaClass.getResource("/games/Rock-Paper-Scissors.lud")).readText()
            val result =
                ProbeOfLudiiAgentControls(LoaderOfLudiiGame()).probe(
                    RequestToProbeLudiiSimulation(source, 67890L),
                )

            result.isSimultaneous shouldBe true
            result.limitsOfPlayers.map { it.observedMaxSeconds } shouldBe listOf(1.25, 2.5)
            result.limitsOfPlayers.all {
                it.observedMaxIterations == 17 && it.observedMaxSearchDepth == 9
            } shouldBe true
            result.cancellation.countOfActivePlayers shouldBe 2
            result.cancellation.countOfAgentsStarted shouldBe 2
            result.cancellation.agentsObservingInterrupt shouldContain 1
            result.cancellation.agentsObservingInterrupt shouldContain 2
            result.cancellation.allActiveAgentsObservedInterrupt shouldBe true
            result.cancellation.modelReadyAfterInterrupt shouldBe true
            result.cancellation.modelRunningAfterInterrupt shouldBe false
            result.cancellation.trialWasUnchanged shouldBe true
            result.limitsOfPlayersDuringPlayout.all {
                it.observedMaxIterations == -1 && it.observedMaxSearchDepth == -1
            } shouldBe true
        }
    })
