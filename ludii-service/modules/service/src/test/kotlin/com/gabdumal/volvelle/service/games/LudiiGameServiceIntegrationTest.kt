package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.LudiiGameCompiler
import com.gabdumal.volvelle.service.ludii.inspection.LudiiGameInspector
import com.gabdumal.volvelle.service.ludii.loading.LudiiGameLoader
import com.gabdumal.volvelle.transport.games.dto.CompileGameRequest
import com.gabdumal.volvelle.transport.games.dto.InspectGameRequest
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe

class LudiiGameServiceIntegrationTest :
    FunSpec({
        val source =
            requireNotNull(javaClass.getResourceAsStream("/games/Tic-Tac-Toe.lud")) {
                "Missing Tic-Tac-Toe integration fixture."
            }.bufferedReader().use { it.readText() }

        test("inspection returns a single game with no option categories or rulesets") {
            val handler = GameInspectionHandler(LudiiGameLoader(), LudiiGameInspector())
            val inspection = handler.inspect(InspectGameRequest(source))

            inspection.defaultEffectiveOptions.shouldBeEmpty()
            inspection.optionCategories.shouldBeEmpty()
            inspection.rulesets.shouldBeEmpty()
        }

        test("an empty option list compiles a game with no option categories") {
            val loader = LudiiGameLoader()
            val handler = GameCompilationHandler(loader, LudiiGameCompiler(loader))
            val compilation = handler.compile(CompileGameRequest(sourceContent = source, optionSettings = emptyList()))

            compilation.successful shouldBe true
            compilation.requestedOptions.shouldBeEmpty()
            compilation.effectiveOptions.shouldBeEmpty()
            compilation.diagnostics.shouldBeEmpty()
        }
    })
