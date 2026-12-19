package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import com.google.gson.JsonParser
import io.kotest.core.spec.style.FunSpec

private fun sharedContractFixture(name: String): String {
    val stream =
        requireNotNull(
            TestOfSharedWorkerContract::class.java.getResourceAsStream("/contracts/$name"),
        ) {
            "Shared contract fixture '$name' was not found."
        }
    return stream.bufferedReader().use { it.readText() }
}

class TestOfSharedWorkerContract :
    FunSpec({
        test("Rust Trial requests match the shared contract fixture") {
            val gson = gsonConfiguredForJsonRpc()
            val fixture = JsonParser.parseString(sharedContractFixture("trial-execution-request.json"))
            val request =
                gson.fromJson(
                    fixture,
                    RequestToExecuteLudiiTrial::class.java,
                )

            check(request.numberOfTrial == 4_294_967_295L)
            check(request.seedOfGame == Long.MIN_VALUE)
            check(request.selections.single().nameOfOption == "Board Size")
            check(gson.toJsonTree(request) == fixture)
        }

        test("Kotlin Trial responses match the shared contract fixture") {
            val gson = gsonConfiguredForJsonRpc()
            val fixture = JsonParser.parseString(sharedContractFixture("trial-execution-response.json"))
            val response =
                gson.fromJson(
                    fixture,
                    ResponseOfLudiiTrialExecution::class.java,
                )

            check(response.outcome is OutcomeOfLudiiTrialExecution.Completed)
            check(gson.toJsonTree(response) == fixture)
        }
    })
