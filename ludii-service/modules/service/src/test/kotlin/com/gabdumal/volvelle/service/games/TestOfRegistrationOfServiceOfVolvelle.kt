package com.gabdumal.volvelle.service.games

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainAll
import org.eclipse.lsp4j.jsonrpc.services.ServiceEndpoints

class TestOfRegistrationOfServiceOfVolvelle :
    FunSpec({
        test("the concrete local service registers every expected RPC method") {
            ServiceEndpoints.getSupportedMethods(ImplementationOfServiceOfVolvelle::class.java).keys shouldContainAll
                listOf(
                    "ping",
                    "game.inspect",
                    "game.compile",
                    "ludii.capabilities",
                    "ludii.probeSimulation",
                    "ludii.agentsForGame",
                    "ludii.probeAgentControls",
                )
        }
    })
