package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe

class IntegrationTestOfLudiiAgentRegistry :
    FunSpec({
        test("lists agents through Ludii's game-filtered registry") {
            val source = requireNotNull(javaClass.getResource("/games/Tic-Tac-Toe.lud")).readText()
            val result = ListerOfLudiiAgents(LoaderOfLudiiGame()).list(RequestToInspectLudiiAgents(source))
            val names = result.registeredAgents.map { it.registeredName }

            result.version shouldBe "1.3.14"
            result.nameOfGame shouldBe "Tic-Tac-Toe"
            result.isAlternating shouldBe true
            result.isSimultaneous shouldBe false
            names shouldContain "Random"
            names shouldContain "UCT"
            names shouldContain "Alpha-Beta"
            result.registeredAgents.all { it.error == null } shouldBe true
            result.registeredAgents.first { it.registeredName == "UCT" }.className shouldBe "search.mcts.MCTS"
            result.registeredAgents.first { it.registeredName == "Random" }.seedability shouldBe "NOT_GUARANTEED"
            result.registeredAgents.first { it.registeredName == "UCT" }.seedability shouldBe "NOT_GUARANTEED"
            result.registeredAgents.first { it.registeredName == "Alpha-Beta" }.seedability shouldBe "NOT_GUARANTEED"
        }

        test("filters registered agents for simultaneous games") {
            val source = requireNotNull(javaClass.getResource("/games/Rock-Paper-Scissors.lud")).readText()
            val result = ListerOfLudiiAgents(LoaderOfLudiiGame()).list(RequestToInspectLudiiAgents(source))
            val names = result.registeredAgents.map { it.registeredName }

            result.isSimultaneous shouldBe true
            names shouldContain "Random"
            names shouldContain "Flat MC"
            names shouldNotContain "UCT"
            names shouldNotContain "Alpha-Beta"
        }
    })
