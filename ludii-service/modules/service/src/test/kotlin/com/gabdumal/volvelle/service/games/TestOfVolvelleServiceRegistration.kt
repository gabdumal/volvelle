package com.gabdumal.volvelle.service.games

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import org.eclipse.lsp4j.jsonrpc.services.ServiceEndpoints

class TestOfVolvelleServiceRegistration :
    FunSpec({
        test("the production sidecar exposes only its supported RPC methods") {
            ServiceEndpoints.getSupportedMethods(ImplementationOfVolvelleService::class.java).keys shouldBe
                setOf(
                    "game.inspect",
                    "game.compile",
                    "ludii.listAgentsForGame",
                    "ludii.inspectAgents",
                )
        }
    })
