package com.gabdumal.volvelle.runtime

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

class TestConfigurationOfLudiiRuntime :
    FunSpec({
        test("defaults to one Trial slot when no override is configured") {
            ConfigurationOfLudiiRuntime.trialSlotCapacity(emptyMap()) shouldBe 1
        }

        test("accepts an explicitly configured positive Trial-slot capacity") {
            ConfigurationOfLudiiRuntime.trialSlotCapacity(
                mapOf(ConfigurationOfLudiiRuntime.ENVIRONMENT_VARIABLE_OF_TRIAL_SLOT_CAPACITY to "8"),
            ) shouldBe 8
        }

        test("rejects a malformed or non-positive Trial-slot capacity") {
            listOf("invalid", "0", "-1").forEach { value ->
                shouldThrow<IllegalArgumentException> {
                    ConfigurationOfLudiiRuntime.trialSlotCapacity(
                        mapOf(ConfigurationOfLudiiRuntime.ENVIRONMENT_VARIABLE_OF_TRIAL_SLOT_CAPACITY to value),
                    )
                }
            }
        }
    })
