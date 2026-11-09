package com.gabdumal.volvelle.transport

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

class PingServiceTest :
    FunSpec({
        test("ping returns pong") {
            PingServiceImpl().ping().get() shouldBe "pong"
        }
    })
