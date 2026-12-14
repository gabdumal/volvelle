package com.gabdumal.volvelle.service.runtime

import com.gabdumal.volvelle.transport.ServiceOfVolvelle
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import org.eclipse.lsp4j.jsonrpc.services.ServiceEndpoints

class TestOfLudiiRuntimeServiceRegistration :
    FunSpec({
        test("one runtime service exposes all game, agent, and Trial RPC methods") {
            ServiceEndpoints.getSupportedMethods(ImplementationOfLudiiRuntimeService::class.java).keys shouldBe
                setOf(
                    "game.inspect",
                    "game.compile",
                    "ludii.listAgentsForGame",
                    "ludii.inspectAgents",
                    "simulation.executeTrial",
                )
            ServiceEndpoints.getSupportedMethods(ServiceOfVolvelle::class.java).keys shouldBe
                setOf(
                    "game.inspect",
                    "game.compile",
                    "ludii.listAgentsForGame",
                    "ludii.inspectAgents",
                    "simulation.executeTrial",
                )
        }
    })
