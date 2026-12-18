package com.gabdumal.volvelle.service.ludii.agents

import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfLudiiOperation
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfSourceMaterialization
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.service.validation.requireContentOfSource
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.ludii.dto.LudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import utils.AIRegistry
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/** Uses Ludii's own registry, which is the source used by its agent-selection UI. */
class ListerOfLudiiAgents(
    private val loader: LoaderOfLudiiGame,
) {
    private val discoveriesByFingerprint = ConcurrentHashMap<String, LudiiAgentsForGame>()

    fun list(request: RequestToInspectLudiiAgents): LudiiAgentsForGame {
        val source = requireContentOfSource(request.contentOfSource)
        val fingerprint = fingerprintOf(source, request.selections)
        discoveriesByFingerprint[fingerprint]?.let { cached ->
            logDiscoveryCacheHit(cached.nameOfGame)
            return cached
        }

        if (discoveriesByFingerprint.size >= MAXIMUM_COUNT_OF_CACHED_DISCOVERIES) {
            discoveriesByFingerprint.clear()
        }

        val startedAt = System.nanoTime()
        var materializationInMilliseconds = 0L
        var gameLoadingInMilliseconds = 0L
        var compatibilityInMilliseconds = 0L
        var discoveredGameName = "unknown"
        var countOfCompatibleAgents = 0
        var currentStage = "source_materialization"

        try {
            val discovery =
                loader.withMaterializedSource(source) { file ->
                    materializationInMilliseconds = elapsedInMilliseconds(startedAt)
                    currentStage = "game_load"
                    val game =
                        measureDuration({ duration -> gameLoadingInMilliseconds = duration }) {
                            executeLudiiOperation("load the game for agent discovery") {
                                loader.loadConfigured(file, request.selections)
                            }
                        }
                    discoveredGameName = game.name()
                    currentStage = "agent_compatibility"
                    val names =
                        measureDuration({ duration -> compatibilityInMilliseconds = duration }) {
                            executeLudiiOperation("discover compatible agents") {
                                AIRegistry.generateValidAgentNames(game)
                            }
                        }
                    countOfCompatibleAgents = names.size

                    LudiiAgentsForGame(
                        version = main.Constants.LUDEME_VERSION,
                        javaVersion = System.getProperty("java.version"),
                        nameOfGame = game.name(),
                        countOfPlayers = game.players().count(),
                        isAlternating = game.isAlternatingMoveGame(),
                        isSimultaneous = game.isSimultaneousMoveGame(),
                        isStochastic = game.isStochasticGame(),
                        gameRandomnessSeedability = "GUARANTEED",
                        gameRandomnessSeedabilityDetails =
                            "Ludii 1.3.14 game stochasticity and randomized setup use Context.rng; " +
                                "the executor restores its SplitMix64 state before game.start.",
                        registeredAgentNames = names,
                        notes =
                            listOf(
                                "Agent names come from utils.AIRegistry.generateValidAgentNames(game), " +
                                    "Ludii 1.3.14's own game-filtered agent registry.",
                                "Agent configuration and random-source details are inspected only after " +
                                    "an agent is selected.",
                                "The registry name is the identifier to persist; several names can " +
                                    "instantiate the same implementation class with different configuration.",
                                "The returned list excludes Human and From JAR special menu entries " +
                                    "because the registry does not report them as playable built-in agents.",
                            ),
                    )
                }

            discoveriesByFingerprint.putIfAbsent(fingerprint, discovery)
            logDiscovery(
                gameName = discoveredGameName,
                materializationInMilliseconds = materializationInMilliseconds,
                gameLoadingInMilliseconds = gameLoadingInMilliseconds,
                compatibilityInMilliseconds = compatibilityInMilliseconds,
                totalInMilliseconds = elapsedInMilliseconds(startedAt),
                countOfCompatibleAgents = countOfCompatibleAgents,
            )
            return discoveriesByFingerprint[fingerprint] ?: discovery
        } catch (failure: ExceptionOfSourceMaterialization) {
            logDiscoveryFailure(
                currentStage,
                materializationInMilliseconds,
                gameLoadingInMilliseconds,
                compatibilityInMilliseconds,
                startedAt,
                failure,
            )
            throw failure
        } catch (failure: ExceptionOfLudiiOperation) {
            logDiscoveryFailure(
                currentStage,
                materializationInMilliseconds,
                gameLoadingInMilliseconds,
                compatibilityInMilliseconds,
                startedAt,
                failure,
            )
            throw failure
        }
    }

    private fun fingerprintOf(
        source: String,
        selections: List<SelectionOfOption>,
    ): String {
        val digest = MessageDigest.getInstance("SHA-256")

        fun updateWithLengthPrefixed(value: String) {
            val bytes = value.toByteArray(StandardCharsets.UTF_8)
            digest.update(ByteBuffer.allocate(Int.SIZE_BYTES).putInt(bytes.size).array())
            digest.update(bytes)
        }
        updateWithLengthPrefixed(source)
        selections
            .sortedWith(compareBy(SelectionOfOption::nameOfOption, SelectionOfOption::nameOfItem))
            .forEach { selection ->
                updateWithLengthPrefixed(selection.nameOfOption)
                updateWithLengthPrefixed(selection.nameOfItem)
            }
        return digest.digest().joinToString("") { byte -> "%02x".format(byte) }
    }

    private fun <T> measureDuration(
        onDurationMeasured: (Long) -> Unit,
        operation: () -> T,
    ): T {
        val startedAt = System.nanoTime()
        return try {
            operation()
        } finally {
            onDurationMeasured(elapsedInMilliseconds(startedAt))
        }
    }

    private fun elapsedInMilliseconds(startedAt: Long): Long =
        (System.nanoTime() - startedAt) / NANOSECONDS_PER_MILLISECOND

    private fun logDiscoveryFailure(
        stage: String,
        materializationInMilliseconds: Long,
        gameLoadingInMilliseconds: Long,
        compatibilityInMilliseconds: Long,
        startedAt: Long,
        failure: RuntimeException,
    ) {
        System.err.println(
            "Ludii agent discovery failed: stage=$stage " +
                "materialization_ms=$materializationInMilliseconds " +
                "game_load_ms=$gameLoadingInMilliseconds " +
                "compatibility_ms=$compatibilityInMilliseconds " +
                "total_ms=${elapsedInMilliseconds(startedAt)} " +
                "failure=${failure.javaClass.simpleName}: ${failure.message}",
        )
    }

    private fun logDiscoveryCacheHit(gameName: String) {
        System.err.println("Ludii agent discovery: game='$gameName' cache=hit")
    }

    private fun logDiscovery(
        gameName: String,
        materializationInMilliseconds: Long,
        gameLoadingInMilliseconds: Long,
        compatibilityInMilliseconds: Long,
        totalInMilliseconds: Long,
        countOfCompatibleAgents: Int,
    ) {
        System.err.println(
            "Ludii agent discovery: game='$gameName' cache=miss " +
                "materialization_ms=$materializationInMilliseconds " +
                "game_load_ms=$gameLoadingInMilliseconds " +
                "compatibility_ms=$compatibilityInMilliseconds " +
                "compatible_agents=$countOfCompatibleAgents total_ms=$totalInMilliseconds",
        )
    }

    private companion object {
        const val MAXIMUM_COUNT_OF_CACHED_DISCOVERIES = 32
        const val NANOSECONDS_PER_MILLISECOND = 1_000_000L
    }
}
