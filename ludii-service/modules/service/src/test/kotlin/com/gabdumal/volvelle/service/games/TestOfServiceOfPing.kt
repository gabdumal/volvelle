package com.gabdumal.volvelle.service.games

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

class TestOfServiceOfPing :
    FunSpec({
        test("ping returns pong") {
            ImplementationOfServiceOfPing().ping().get() shouldBe "pong"
        }
    })
