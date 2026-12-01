package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import other.AI
import utils.AIRegistry

/** Uses Ludii's own registry, which is the source used by its agent-selection UI. */
class ListerOfLudiiAgents(
    private val loader: LoaderOfLudiiGame,
) {
    fun list(request: RequestToInspectLudiiAgents): DtoOfLudiiAgentsForGame {
        val source =
            request.contentOfSource
                ?.takeIf(String::isNotBlank)
                ?: throw IllegalArgumentException("contentOfSource is required and must contain a .lud description.")

        return loader.withMaterializedSource(source) { file ->
            val game =
                if (request.settingsOfOptions.isEmpty()) {
                    loader.loadDefault(file)
                } else {
                    loader.loadConfigured(file, request.settingsOfOptions)
                }
            val names = AIRegistry.generateValidAgentNames(game)
            val agents = names.map(::describeRegisteredAgent)
            DtoOfLudiiAgentsForGame(
                version = main.Constants.LUDEME_VERSION,
                javaVersion = System.getProperty("java.version"),
                nameOfGame = game.name(),
                countOfPlayers = game.players().count(),
                isAlternating = game.isAlternatingMoveGame(),
                isSimultaneous = game.isSimultaneousMoveGame(),
                isStochastic = game.isStochasticGame(),
                gameRandomnessSeedability = "GUARANTEED",
                gameRandomnessSeedabilityDetails =
                    "Ludii 1.3.14 game stochasticity and randomized setup use Context.rng; the executor restores its SplitMix64 state before game.start.",
                registeredAgents = agents,
                notes =
                    listOf(
                        "Agent names come from utils.AIRegistry.generateValidAgentNames(game), Ludii 1.3.14's own game-filtered agent registry.",
                        "The registry name is the identifier to persist; several names can instantiate the same implementation class with different configuration.",
                        "The returned list excludes Human and From JAR special menu entries because the registry does not report them as playable built-in agents.",
                        "Registry availability is not a seedability guarantee. Audit the complete agent and strategy path before promising deterministic replay.",
                    ),
            )
        }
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
                                "The registry did not create an AI instance," +
                                    " so its random sources could not be classified.",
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
                            "The registry entry could not be instantiated" + " for random-source inspection.",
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
                "This implementation or its built-in strategy path uses ThreadLocalRandom in Ludii 1.3.14; Context seeding does not control that source."
        } else {
            SEEDABILITY_UNVERIFIED to
                "No deterministic-seeding guarantee has been established for this complete agent and its configured strategy path."
        }

    private companion object {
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

    private fun AI.readIntLimit(methodName: String): Int? =
        runCatching {
            AI::class.java
                .getDeclaredMethod(methodName)
                .apply { isAccessible = true }
                .invoke(this) as Int
        }.getOrNull()
}
