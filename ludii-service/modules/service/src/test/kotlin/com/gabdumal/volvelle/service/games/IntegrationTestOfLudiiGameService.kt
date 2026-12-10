package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe

class IntegrationTestOfLudiiGameService :
    FunSpec({
        val source =
            requireNotNull(javaClass.getResourceAsStream("/games/Tic-Tac-Toe.lud")) {
                "Missing Tic-Tac-Toe integration fixture."
            }.bufferedReader().use { it.readText() }

        test("inspection returns one default origin definition when no Options or rulesets are declared") {
            val handler = HandlerOfGameInspection(LoaderOfLudiiGame(), InspectorOfLudiiGame())
            val inspection = handler.inspect(RequestToInspectGame(source))

            inspection.options.shouldBeEmpty()
            inspection.originDefinitions
                .filter { it.kind == KindOfOriginDefinitionInLudiiInspection.RULESET }
                .shouldBeEmpty()
            inspection.originDefinitions.single().displayName shouldBe "Default game"
        }

        test("an empty selection list compiles a game with no Options") {
            val loader = LoaderOfLudiiGame()
            val handler = HandlerOfGameCompilation(loader, CompilerOfLudiiGame(loader))
            val compilation =
                handler.compile(
                    RequestToCompileGame(contentOfSource = source, selections = emptyList()),
                )

            compilation.successOfCompilation shouldBe true
            compilation.diagnostics.shouldBeEmpty()
        }
    })
