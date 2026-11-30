package com.gabdumal.volvelle.service.ludii.capabilities

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe

class TestOfInspectorOfLudiiCapabilities :
    FunSpec({
        test("reports the real Ludii 1.3.14 package names and discovers built-in agents") {
            val inventory = InspectorOfLudiiCapabilities(javaClass.classLoader).inspect()

            inventory.version shouldBe "1.3.14"
            inventory.classes.filter { it.present }.map { it.name } shouldContain "game.Game"
            inventory.classes.filter { it.present }.map { it.name } shouldContain "other.AI"
            inventory.classes.filter { it.present }.map { it.name } shouldContain "utils.AIRegistry"
            inventory.classes.filter { it.present }.map { it.name } shouldContain
                "org.apache.commons.rng.core.source64.SplitMix64"

            val randomAgent = inventory.discoveredAgents.first { it.name == "utils.RandomAI" }
            randomAgent.present shouldBe true
            randomAgent.friendlyName shouldBe "Random"
            randomAgent.hasPublicNoArgumentConstructor shouldBe true

            inventory.randomSources.map { it.source } shouldContain "Ludii Context rules RNG"
            inventory.randomSources.map { it.source } shouldContain "utils.RandomAI"
        }

        test("reports a stable candidate class inventory") {
            val inspector = InspectorOfLudiiCapabilities(javaClass.classLoader)

            val first = inspector.inspect()
            val second = inspector.inspect()

            first.classes.map { it.name } shouldBe second.classes.map { it.name }
            first.discoveredAgents.map { it.name } shouldBe second.discoveredAgents.map { it.name }
        }
    })
