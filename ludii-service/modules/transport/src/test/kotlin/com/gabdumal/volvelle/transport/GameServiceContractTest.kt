package com.gabdumal.volvelle.transport

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainAll
import org.eclipse.lsp4j.jsonrpc.services.ServiceEndpoints

class GameServiceContractTest :
    FunSpec({
        test("LSP4J registers the exact dotted wire method names") {
            ServiceEndpoints.getSupportedMethods(VolvelleService::class.java).keys shouldContainAll
                listOf("ping", "game.inspect", "game.compile")
        }
    })
