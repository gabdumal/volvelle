package com.gabdumal.volvelle.service.ludii.strategies

import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfLudiiOperation
import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfSourceMaterialization
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.service.validation.requireContentOfSource
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.ludii.dto.DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame
import utils.AIRegistry
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/** Uses Ludii's own registry, which is the source used by Ludii strategy selection. */
class DiscovererOfCompatibleRegisteredAgentStrategiesForLudiiGame(
    private val loaderOfLudiiGame: LoaderOfLudiiGame,
) {
    private val discoveriesByGameConfigurationFingerprint =
        ConcurrentHashMap<String, DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame>()

    fun discoverCompatibleRegisteredAgentStrategiesForLudiiGame(
        request: RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame,
    ): DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame {
        val contentOfSource = requireContentOfSource(request.contentOfSource)
        val fingerprintOfGameConfiguration =
            createFingerprintOfGameAndSelections(contentOfSource, request.selections)
        discoveriesByGameConfigurationFingerprint[fingerprintOfGameConfiguration]?.let { cached ->
            logRegisteredAgentStrategyDiscoveryCacheHit(cached.nameOfLudiiGame)
            return cached
        }

        if (
            discoveriesByGameConfigurationFingerprint.size >= MAXIMUM_COUNT_OF_CACHED_STRATEGY_DISCOVERIES
        ) {
            discoveriesByGameConfigurationFingerprint.clear()
        }

        val startedAtInNanoseconds = System.nanoTime()
        var durationOfMaterializationInMilliseconds = 0L
        var durationOfGameLoadingInMilliseconds = 0L
        var durationOfCompatibilityCheckInMilliseconds = 0L
        var nameOfLudiiGame = "unknown"
        var countOfCompatibleRegisteredAgentStrategies = 0
        var nameOfCurrentStage = "source_materialization"

        try {
            val discoveryOfCompatibleRegisteredAgentStrategies =
                loaderOfLudiiGame.withMaterializedSource(contentOfSource) { file ->
                    durationOfMaterializationInMilliseconds = elapsedInMillisecondsSince(startedAtInNanoseconds)
                    nameOfCurrentStage = "game_load"
                    val gameOfSelectedConfiguration =
                        measureDuration({ duration -> durationOfGameLoadingInMilliseconds = duration }) {
                            executeLudiiOperation("load the game for registered strategy discovery") {
                                loaderOfLudiiGame.loadConfigured(file, request.selections)
                            }
                        }
                    nameOfLudiiGame = gameOfSelectedConfiguration.name()
                    nameOfCurrentStage = "registered_agent_strategy_compatibility"
                    val registeredAgentStrategyNames =
                        measureDuration({ duration -> durationOfCompatibilityCheckInMilliseconds = duration }) {
                            executeLudiiOperation("discover compatible registered Agent strategies") {
                                AIRegistry.generateValidAgentNames(gameOfSelectedConfiguration)
                            }
                        }
                    countOfCompatibleRegisteredAgentStrategies = registeredAgentStrategyNames.size

                    DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame(
                        versionOfLudii = main.Constants.LUDEME_VERSION,
                        versionOfJava = System.getProperty("java.version"),
                        nameOfLudiiGame = nameOfLudiiGame,
                        countOfPlayers = gameOfSelectedConfiguration.players().count(),
                        registeredAgentStrategyNames = registeredAgentStrategyNames,
                    )
                }

            discoveriesByGameConfigurationFingerprint.putIfAbsent(
                fingerprintOfGameConfiguration,
                discoveryOfCompatibleRegisteredAgentStrategies,
            )
            logRegisteredAgentStrategyDiscovery(
                nameOfLudiiGame = nameOfLudiiGame,
                durationOfMaterializationInMilliseconds = durationOfMaterializationInMilliseconds,
                durationOfGameLoadingInMilliseconds = durationOfGameLoadingInMilliseconds,
                durationOfCompatibilityCheckInMilliseconds = durationOfCompatibilityCheckInMilliseconds,
                durationOfDiscoveryInMilliseconds = elapsedInMillisecondsSince(startedAtInNanoseconds),
                countOfCompatibleRegisteredAgentStrategies = countOfCompatibleRegisteredAgentStrategies,
            )
            return discoveriesByGameConfigurationFingerprint[fingerprintOfGameConfiguration]
                ?: discoveryOfCompatibleRegisteredAgentStrategies
        } catch (failure: ExceptionOfSourceMaterialization) {
            logRegisteredAgentStrategyDiscoveryFailure(
                nameOfCurrentStage,
                durationOfMaterializationInMilliseconds,
                durationOfGameLoadingInMilliseconds,
                durationOfCompatibilityCheckInMilliseconds,
                startedAtInNanoseconds,
                failure,
            )
            throw failure
        } catch (failure: ExceptionOfLudiiOperation) {
            logRegisteredAgentStrategyDiscoveryFailure(
                nameOfCurrentStage,
                durationOfMaterializationInMilliseconds,
                durationOfGameLoadingInMilliseconds,
                durationOfCompatibilityCheckInMilliseconds,
                startedAtInNanoseconds,
                failure,
            )
            throw failure
        }
    }

    private fun createFingerprintOfGameAndSelections(
        contentOfSource: String,
        selections: List<SelectionOfOption>,
    ): String {
        val fingerprintDigest = MessageDigest.getInstance("SHA-256")

        fun updateWithLengthPrefixed(value: String) {
            val bytes = value.toByteArray(StandardCharsets.UTF_8)
            fingerprintDigest.update(ByteBuffer.allocate(Int.SIZE_BYTES).putInt(bytes.size).array())
            fingerprintDigest.update(bytes)
        }
        updateWithLengthPrefixed(contentOfSource)
        selections
            .sortedWith(compareBy(SelectionOfOption::nameOfOption, SelectionOfOption::nameOfItem))
            .forEach { selection ->
                updateWithLengthPrefixed(selection.nameOfOption)
                updateWithLengthPrefixed(selection.nameOfItem)
            }
        return fingerprintDigest.digest().joinToString("") { byte -> "%02x".format(byte) }
    }

    private fun <T> measureDuration(
        onDurationMeasured: (Long) -> Unit,
        operation: () -> T,
    ): T {
        val startedAtInNanoseconds = System.nanoTime()
        return try {
            operation()
        } finally {
            onDurationMeasured(elapsedInMillisecondsSince(startedAtInNanoseconds))
        }
    }

    private fun elapsedInMillisecondsSince(startedAtInNanoseconds: Long): Long =
        (System.nanoTime() - startedAtInNanoseconds) / NANOSECONDS_PER_MILLISECOND

    private fun logRegisteredAgentStrategyDiscoveryFailure(
        nameOfCurrentStage: String,
        durationOfMaterializationInMilliseconds: Long,
        durationOfGameLoadingInMilliseconds: Long,
        durationOfCompatibilityCheckInMilliseconds: Long,
        startedAtInNanoseconds: Long,
        failure: RuntimeException,
    ) {
        System.err.println(
            "Ludii registered Agent strategy discovery failed: stage=$nameOfCurrentStage " +
                "materialization_ms=$durationOfMaterializationInMilliseconds " +
                "game_load_ms=$durationOfGameLoadingInMilliseconds " +
                "compatibility_ms=$durationOfCompatibilityCheckInMilliseconds " +
                "total_ms=${elapsedInMillisecondsSince(startedAtInNanoseconds)} " +
                "failure=${failure.javaClass.simpleName}: ${failure.message}",
        )
    }

    private fun logRegisteredAgentStrategyDiscoveryCacheHit(nameOfLudiiGame: String) {
        System.err.println("Ludii registered Agent strategy discovery: game='$nameOfLudiiGame' cache=hit")
    }

    private fun logRegisteredAgentStrategyDiscovery(
        nameOfLudiiGame: String,
        durationOfMaterializationInMilliseconds: Long,
        durationOfGameLoadingInMilliseconds: Long,
        durationOfCompatibilityCheckInMilliseconds: Long,
        durationOfDiscoveryInMilliseconds: Long,
        countOfCompatibleRegisteredAgentStrategies: Int,
    ) {
        System.err.println(
            "Ludii registered Agent strategy discovery: game='$nameOfLudiiGame' cache=miss " +
                "materialization_ms=$durationOfMaterializationInMilliseconds " +
                "game_load_ms=$durationOfGameLoadingInMilliseconds " +
                "compatibility_ms=$durationOfCompatibilityCheckInMilliseconds " +
                "compatible_registered_agent_strategies=$countOfCompatibleRegisteredAgentStrategies " +
                "total_ms=$durationOfDiscoveryInMilliseconds",
        )
    }

    private companion object {
        const val MAXIMUM_COUNT_OF_CACHED_STRATEGY_DISCOVERIES = 32
        const val NANOSECONDS_PER_MILLISECOND = 1_000_000L
    }
}
