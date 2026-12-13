package com.gabdumal.volvelle.simulation.worker

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

class TestOfSimulationWorkerConfiguration :
    FunSpec({
        test("defaults to one execution slot when the experimental setting is absent") {
            ConfigurationOfSimulationWorker.parseExperimentalTrialSlots(null) shouldBe 1
        }

        test("accepts one production slot explicitly") {
            ConfigurationOfSimulationWorker.parseExperimentalTrialSlots("1") shouldBe 1
        }

        test("accepts two experimental slots") {
            ConfigurationOfSimulationWorker.parseExperimentalTrialSlots("2") shouldBe 2
        }

        test("rejects unsupported or malformed execution slot counts") {
            listOf("", "0", "3", "-1", "two").forEach { value ->
                shouldThrow<IllegalArgumentException> {
                    ConfigurationOfSimulationWorker.parseExperimentalTrialSlots(value)
                }
            }
        }
    })
