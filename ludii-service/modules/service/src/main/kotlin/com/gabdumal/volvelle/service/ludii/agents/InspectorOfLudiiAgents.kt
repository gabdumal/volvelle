package com.gabdumal.volvelle.service.ludii.agents

import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import other.AI
import utils.AIRegistry
import java.util.concurrent.ConcurrentHashMap

/** Describes selected Ludii agents; results are cached because registry defaults are stable. */
class InspectorOfLudiiAgents {
    private val configurationsByRegisteredName = ConcurrentHashMap<String, DtoOfLudiiRegisteredAgent>()

    fun inspect(request: RequestToInspectLudiiAgentConfigurations): List<DtoOfLudiiRegisteredAgent> =
        request.registeredNames
            .distinct()
            .map(::inspectRegisteredAgent)

    private fun inspectRegisteredAgent(registeredName: String): DtoOfLudiiRegisteredAgent {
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

    private fun describeRegisteredAgent(name: String): DtoOfLudiiRegisteredAgent =
        runCatching { AIRegistry.fromRegistry(name) }
            .fold(
                onSuccess = { agent ->
                    if (agent == null) {
                        DtoOfLudiiRegisteredAgent(
                            registeredName = name,
                            className = null,
                            friendlyName = null,
                            defaultMaxSecondsPerMove = null,
                            defaultMaxIterationsPerMove = null,
                            defaultMaxSearchDepthPerMove = null,
                            defaultLeniency = null,
                            seedability = SEEDABILITY_UNVERIFIED,
                            seedabilityDetails =
                                "The registry did not create an AI instance, so its random sources " +
                                    "could not be classified.",
                            error = "Ludii registry returned no AI instance for this entry.",
                        )
                    } else {
                        agent.toDto(name)
                    }
                },
                onFailure = { failure ->
                    DtoOfLudiiRegisteredAgent(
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
                },
            )

    private fun AI.toDto(name: String): DtoOfLudiiRegisteredAgent {
        val seedability = seedabilityFor(javaClass.name)
        return DtoOfLudiiRegisteredAgent(
            registeredName = name,
            className = javaClass.name,
            friendlyName = friendlyName(),
            defaultMaxSecondsPerMove = maxSecondsPerMove(),
            defaultMaxIterationsPerMove = readIntLimit("maxIterationsPerMove"),
            defaultMaxSearchDepthPerMove = readIntLimit("maxSearchDepthPerMove"),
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

    private fun AI.readIntLimit(methodName: String): Int? =
        runCatching {
            AI::class.java
                .getDeclaredMethod(methodName)
                .apply { isAccessible = true }
                .invoke(this) as Int
        }.getOrNull()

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
