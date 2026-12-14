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
            seedability = SEEDABILITY_UNVERIFIED,
            seedabilityDetails =
                "The registry did not create an AI instance, so its random sources could not be classified.",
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
        seedability = SEEDABILITY_UNVERIFIED,
        seedabilityDetails =
            "The registry entry could not be instantiated for random-source inspection.",
        error = failure.message ?: failure.javaClass.name,
    )

    /** Adapts Ludii's closeAI lifecycle to Kotlin's exception-safe use contract. */
    private fun <T> AI.inspectAndClose(operation: (AI) -> T): T =
        AutoCloseable { this.closeAI() }.use { operation(this) }

    private fun AI.toDto(name: String): LudiiRegisteredAgent {
        val seedability = seedabilityFor(javaClass.name)
        return LudiiRegisteredAgent(
            registeredName = name,
            className = javaClass.name,
            friendlyName = friendlyName(),
            defaultMaxSecondsPerMove = maxSecondsPerMove(),
            defaultMaxIterationsPerMove = readIntLimitOrNull("maxIterationsPerMove"),
            defaultMaxSearchDepthPerMove = readIntLimitOrNull("maxSearchDepthPerMove"),
            defaultLeniency = leniency(),
            seedability = seedability.first,
            seedabilityDetails = seedability.second,
        )
    }

    private fun seedabilityFor(className: String): Pair<String, String> =
        if (className in KNOWN_NON_SEEDABLE_AGENT_CLASSES) {
            SEEDABILITY_NOT_GUARANTEED to
                "This implementation or its built-in strategy path uses ThreadLocalRandom in Ludii 1.3.14; " +
                "Context seeding does not control that source."
        } else {
            SEEDABILITY_UNVERIFIED to
                "No deterministic-seeding guarantee has been established for this complete agent and " +
                "its configured strategy path."
        }

    private companion object {
        const val MAXIMUM_COUNT_OF_CACHED_CONFIGURATIONS = 128
        const val NANOSECONDS_PER_MILLISECOND = 1_000_000L
        const val SEEDABILITY_NOT_GUARANTEED = "NOT_GUARANTEED"
        const val SEEDABILITY_UNVERIFIED = "UNVERIFIED"

        val KNOWN_NON_SEEDABLE_AGENT_CLASSES =
            setOf(
                "utils.RandomAI",
                "search.flat.FlatMonteCarlo",
                "search.flat.HeuristicSampling",
                "search.flat.OnePlyNoHeuristic",
                "search.mcts.MCTS",
                "search.minimax.AlphaBetaSearch",
                "search.minimax.BRSPlus",
                "search.minimax.HybridUBFM",
                "search.minimax.UBFM",
                "search.minimax.BiasedUBFM",
                "search.minimax.LazyUBFM",
                "search.pns.ProofNumberSearch",
            )
    }
}
