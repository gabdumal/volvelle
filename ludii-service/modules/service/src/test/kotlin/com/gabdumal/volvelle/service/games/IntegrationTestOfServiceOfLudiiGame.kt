package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe

class IntegrationTestOfServiceOfLudiiGame :
    FunSpec({
        val source =
            requireNotNull(javaClass.getResourceAsStream("/games/Tic-Tac-Toe.lud")) {
                "Missing Tic-Tac-Toe integration fixture."
            }.bufferedReader().use { it.readText() }

        test("inspection returns a single game with no option categories or rulesets") {
            val handler = HandlerOfInspectionOfGame(LoaderOfLudiiGame(), InspectorOfLudiiGame())
            val inspection = handler.inspect(RequestToInspectGame(source))

            inspection.defaultOptionsInEffect.shouldBeEmpty()
            inspection.categoriesOfOptions.shouldBeEmpty()
            inspection.rulesets.shouldBeEmpty()
        }

        test("an empty option list compiles a game with no option categories") {
            val loader = LoaderOfLudiiGame()
            val handler = HandlerOfCompilationOfGame(loader, CompilerOfLudiiGame(loader))
            val compilation =
                handler.compile(
                    RequestToCompileGame(contentOfSource = source, settingsOfOptions = emptyList()),
                )

            compilation.successOfCompilation shouldBe true
            compilation.optionsOfRequest.shouldBeEmpty()
            compilation.optionsInEffect.shouldBeEmpty()
            compilation.diagnostics.shouldBeEmpty()
        }
    })
