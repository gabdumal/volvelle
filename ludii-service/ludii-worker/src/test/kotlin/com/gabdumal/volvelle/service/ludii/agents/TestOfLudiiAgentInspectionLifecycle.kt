package com.gabdumal.volvelle.service.ludii.agents

import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import org.json.JSONException
import other.AI
import other.context.Context
import other.move.Move

class TestOfLudiiAgentInspectionLifecycle :
    FunSpec({
        test("closes the temporary registry AI after reading its metadata") {
            val agent = AgentForInspection()
            val inspector = InspectorOfLudiiAgents { agent }

            val inspected = inspector.inspect(RequestToInspectLudiiAgentConfigurations(listOf("test-agent"))).single()

            inspected.registeredName shouldBe "test-agent"
            inspected.error shouldBe null
            agent.wasClosed shouldBe true
        }

        test("returns an inspection error for known recoverable registry failures") {
            val failures =
                listOf(
                    IllegalArgumentException("Invalid registry configuration."),
                    IllegalStateException("Registry is unavailable."),
                    SecurityException("Registry access was denied."),
                    JSONException("Registry JSON is invalid."),
                )

            failures.forEach { failure ->
                val registeredName = "agent-${failure.javaClass.simpleName}"
                val inspector = InspectorOfLudiiAgents { throw failure }

                val inspected =
                    inspector.inspect(RequestToInspectLudiiAgentConfigurations(listOf(registeredName))).single()

                inspected.registeredName shouldBe registeredName
                inspected.error shouldBe failure.message
            }
        }

        test("does not normalize fatal errors from the Ludii registry") {
            val inspector = InspectorOfLudiiAgents { throw AssertionError("Fatal registry failure.") }

            shouldThrow<AssertionError> {
                inspector.inspect(RequestToInspectLudiiAgentConfigurations(listOf("fatal-agent")))
            }
        }
    })

private class AgentForInspection : AI() {
    var wasClosed = false
        private set

    override fun initAI(
        game: game.Game,
        playerID: Int,
    ) = Unit

    override fun selectAction(
        game: game.Game,
        context: Context,
        maxSeconds: Double,
        maxIterations: Int,
        maxDepth: Int,
    ): Move = error("Agent metadata inspection must not request a move.")

    override fun closeAI() {
        wasClosed = true
    }
}
