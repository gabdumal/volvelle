package com.gabdumal.volvelle.service.ludii.agents

import com.gabdumal.volvelle.transport.ludii.dto.LudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import org.json.JSONException
import other.AI
import utils.AIRegistry
import java.util.concurrent.ConcurrentHashMap

/** Describes selected Ludii agents; results are cached because registry defaults are stable. */
class InspectorOfLudiiAgents(
    private val resolveAgent: (String) -> AI? = { registeredName -> AIRegistry.fromRegistry(registeredName) },
) {
    private val configurationsByRegisteredName = ConcurrentHashMap<String, LudiiRegisteredAgent>()

    fun inspect(request: RequestToInspectLudiiAgentConfigurations): List<LudiiRegisteredAgent> =
        request.registeredNames
            .distinct()
            .map(::inspectRegisteredAgent)

    private fun inspectRegisteredAgent(registeredName: String): LudiiRegisteredAgent {
        require(registeredName.isNotBlank()) { "registeredNames must not contain blank names." }

        configurationsByRegisteredName[registeredName]?.let {
            System.err.println("Ludii agent configuration: name='$registeredName' cache=hit")
            return it
        }

        if (configurationsByRegisteredName.size >= MAXIMUM_COUNT_OF_CACHED_CONFIGURATIONS) {
            configurationsByRegisteredName.clear()
        }

        val startedAt = System.nanoTime()
        val inspected = describeRegisteredAgent(registeredName)
        if (inspected.error == null) {
            configurationsByRegisteredName.putIfAbsent(registeredName, inspected)
        }
        System.err.println(
            "Ludii agent configuration: name='$registeredName' cache=miss " +
                "duration_ms=${(System.nanoTime() - startedAt) / NANOSECONDS_PER_MILLISECOND} " +
                "successful=${inspected.error == null}",
        )
        return configurationsByRegisteredName[registeredName] ?: inspected
    }

    private fun describeRegisteredAgent(name: String): LudiiRegisteredAgent =
        try {
            val agent = resolveAgent(name)
            if (agent == null) {
                missingAgentDescription(name)
            } else {
                agent.inspectAndClose { it.toDto(name) }
            }
        } catch (failure: IllegalArgumentException) {
            failedAgentDescription(name, failure)
        } catch (failure: IllegalStateException) {
            failedAgentDescription(name, failure)
        } catch (failure: SecurityException) {
            failedAgentDescription(name, failure)
        } catch (failure: JSONException) {
            failedAgentDescription(name, failure)
        }

    private fun missingAgentDescription(name: String) =
        LudiiRegisteredAgent(
            registeredName = name,
            className = null,
            friendlyName = null,
            defaultMaxSecondsPerMove = null,
            defaultMaxIterationsPerMove = null,
            defaultMaxSearchDepthPerMove = null,
            defaultLeniency = null,
            error = "Ludii registry returned no AI instance for this entry.",
        )

    private fun failedAgentDescription(
        name: String,
        failure: Exception,
    ) = LudiiRegisteredAgent(
        registeredName = name,
        className = null,
        friendlyName = null,
        defaultMaxSecondsPerMove = null,
        defaultMaxIterationsPerMove = null,
        defaultMaxSearchDepthPerMove = null,
        defaultLeniency = null,
        error = failure.message ?: failure.javaClass.name,
    )

    /** Adapts Ludii's closeAI lifecycle to Kotlin's exception-safe use contract. */
    private fun <T> AI.inspectAndClose(operation: (AI) -> T): T =
        AutoCloseable { this.closeAI() }.use { operation(this) }

    private fun AI.toDto(name: String): LudiiRegisteredAgent =
        LudiiRegisteredAgent(
            registeredName = name,
            className = javaClass.name,
            friendlyName = friendlyName(),
            defaultMaxSecondsPerMove = maxSecondsPerMove(),
            defaultMaxIterationsPerMove = readIntLimitOrNull("maxIterationsPerMove"),
            defaultMaxSearchDepthPerMove = readIntLimitOrNull("maxSearchDepthPerMove"),
            defaultLeniency = leniency(),
        )

    private companion object {
        const val MAXIMUM_COUNT_OF_CACHED_CONFIGURATIONS = 128
        const val NANOSECONDS_PER_MILLISECOND = 1_000_000L
    }
}
