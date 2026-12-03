package com.gabdumal.volvelle.service.games

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import org.eclipse.lsp4j.jsonrpc.services.ServiceEndpoints

class TestOfRegistrationOfServiceOfVolvelle :
    FunSpec({
        test("the production sidecar exposes only its supported RPC methods") {
            ServiceEndpoints.getSupportedMethods(ImplementationOfServiceOfVolvelle::class.java).keys shouldBe
                setOf(
                    "ping",
                    "game.inspect",
                    "game.compile",
                    "ludii.agentsForGame",
                    "ludii.inspectAgents",
                )
        }
    })
