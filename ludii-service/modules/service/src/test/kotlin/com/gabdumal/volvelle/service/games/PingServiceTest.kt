package com.gabdumal.volvelle.service.games

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

class PingServiceTest :
    FunSpec({
        test("ping returns pong") {
            PingServiceImpl().ping().get() shouldBe "pong"
        }
    })
