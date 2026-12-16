package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfSourceMaterialization
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import org.apache.commons.rng.core.source64.SplitMix64
import other.AI
import other.context.Context
import other.trial.Trial
import utils.AIRegistry
import java.util.concurrent.CancellationException

/**
 * Loads and executes exactly one Ludii trial. It owns no queue, lifecycle, or persistence.
 * Registered Ludii AIs do not expose a supported seed setter. The game seed controls the
 * Context RNG; agent-internal randomness such as ThreadLocalRandom remains outside that guarantee.
 */
enum class PhaseOfLudiiTrialExecution {
    SOURCE_MATERIALIZATION,
    SOURCE_METADATA_PREPARATION,
    OPTION_CONFIGURATION,
    GAME_COMPILATION,
    REQUEST_VALIDATION,
    TRIAL_INITIALIZATION,
    AGENT_INITIALIZATION,
    PLAYBACK,
    RESULT_MAPPING,
    AGENT_CLEANUP,
}

fun interface ObserverOfLudiiTrialExecution {
    /** Implementations must be non-throwing and must not retain Trial-owned Ludii objects. */
    fun record(
        phase: PhaseOfLudiiTrialExecution,
        durationNanoseconds: Long,
    )

    /** Called immediately before a measured execution phase begins. */
    fun phaseStarted(phase: PhaseOfLudiiTrialExecution) = Unit
}

class ExecutorOfLudiiTrial(
    private val loader: LoaderOfLudiiGame,
    private val observer: ObserverOfLudiiTrialExecution? = null,
    internal val allowExperimentalConcurrentWorkloads: Boolean = false,
    resolveAgent: (String) -> AI? = { registeredName -> AIRegistry.fromRegistry(registeredName) },
) {
    private val validator =
        ValidatorOfLudiiTrialRequest(
            actualLudiiVersion = { main.Constants.LUDEME_VERSION },
            actualJavaVersion = { System.getProperty("java.version") },
        )
    private val factoryOfAgents =
        FactoryOfLudiiTrialAgents(resolveAgent = resolveAgent)
    private val executorOfPlayback = ExecutorOfLudiiTrialPlayback()
    private val mapperOfResult = MapperOfLudiiTrialResult()
    private var includePreparedWorkloadProfilesForCertification = false

    fun execute(
        request: RequestToExecuteLudiiTrial,
        observerForExecution: ObserverOfLudiiTrialExecution? = observer,
        checkpoint: () -> Unit = {},
    ): ResponseOfLudiiTrialExecution =
        try {
            checkpoint()
            ResponseOfLudiiTrialExecution(executeOne(request, observerForExecution, checkpoint))
        } catch (failure: CancellationException) {
            throw failure
        } catch (failure: IllegalArgumentException) {
            failedResponse(failure)
        } catch (failure: IllegalStateException) {
            failedResponse(failure)
        } catch (failure: SecurityException) {
            failedResponse(failure)
        } catch (failure: ExceptionOfSourceMaterialization) {
            failedResponse(failure)
        }

    private fun executeOne(
        request: RequestToExecuteLudiiTrial,
        observerForExecution: ObserverOfLudiiTrialExecution?,
        checkpoint: () -> Unit,
    ): OutcomeOfLudiiTrialExecution {
        checkpoint()
        measure(PhaseOfLudiiTrialExecution.REQUEST_VALIDATION, observerForExecution) {
            validator.validateRuntimeVersions(request)
        }
        checkpoint()
        val sourceMaterializationStartedAt = System.nanoTime()
        observerForExecution?.phaseStarted(PhaseOfLudiiTrialExecution.SOURCE_MATERIALIZATION)
        val profileForConcurrentExecution = matchingWorkloadProfile(request)
        return try {
            loader.withMaterializedSource(request.contentOfSource) { file ->
                checkpoint()
                val gamePreparation =
                    loader.prepareConfigured(file, request.selections, observerForExecution)
                val game = gamePreparation.game
                checkpoint()
                if (profileForConcurrentExecution != null) {
                    require(profileForConcurrentExecution.matchesCompiledGame(game)) {
                        "The compiled Ludii Game does not match the reviewed concurrent workload profile " +
                            "'${profileForConcurrentExecution.id}'."
                    }
                }
                checkpoint()
                val countOfPlayers = game.players().count()
                measure(PhaseOfLudiiTrialExecution.REQUEST_VALIDATION, observerForExecution) {
                    checkpoint()
                    validator.validateRequest(request, countOfPlayers)
                }
                val initializedTrial =
                    measure(PhaseOfLudiiTrialExecution.TRIAL_INITIALIZATION, observerForExecution) {
                        checkpoint()
                        initializeTrial(request, game, checkpoint)
                    }
                checkpoint()
                val agents =
                    measure(PhaseOfLudiiTrialExecution.AGENT_INITIALIZATION, observerForExecution) {
                        checkpoint()
                        factoryOfAgents.initialize(
                            request,
                            game,
                            countOfPlayers,
                            checkpoint,
                            useSeededContextCopies =
                                allowExperimentalConcurrentWorkloads && profileForConcurrentExecution != null,
                        )
                    }
                val outcome =
                    runCatching {
                        val playback =
                            measure(PhaseOfLudiiTrialExecution.PLAYBACK, observerForExecution) {
                                executorOfPlayback.execute(
                                    game = game,
                                    context = initializedTrial.context,
                                    countOfPlayers = countOfPlayers,
                                    agents = agents,
                                    maxTurnsPerPlayer = request.maxTurnsPerPlayer,
                                    checkpoint = checkpoint,
                                )
                            }
                        measure(PhaseOfLudiiTrialExecution.RESULT_MAPPING, observerForExecution) {
                            checkpoint()
                            mapperOfResult.createOutcome(initializedTrial, agents, playback, countOfPlayers)
                        }
                    }
                try {
                    outcome.getOrThrow()
                } finally {
                    measure(PhaseOfLudiiTrialExecution.AGENT_CLEANUP, observerForExecution) {
                        factoryOfAgents.close(agents, outcome.exceptionOrNull())
                    }
                }
            }
        } finally {
            recordPhase(
                observerForExecution,
                PhaseOfLudiiTrialExecution.SOURCE_MATERIALIZATION,
                System.nanoTime() - sourceMaterializationStartedAt,
            )
        }
    }

    private inline fun <T> measure(
        phase: PhaseOfLudiiTrialExecution,
        observerForExecution: ObserverOfLudiiTrialExecution?,
        operation: () -> T,
    ): T {
        observerForExecution?.phaseStarted(phase)
        val startedAt = System.nanoTime()
        return try {
            operation()
        } finally {
            recordPhase(observerForExecution, phase, System.nanoTime() - startedAt)
        }
    }

    private fun recordPhase(
        observerForExecution: ObserverOfLudiiTrialExecution?,
        phase: PhaseOfLudiiTrialExecution,
        durationNanoseconds: Long,
    ) {
        observerForExecution?.record(phase, durationNanoseconds)
    }

    private fun initializeTrial(
        request: RequestToExecuteLudiiTrial,
        game: game.Game,
        checkpoint: () -> Unit,
    ): InitializedTrial {
        checkpoint()
        val context = Context(game, Trial(game))
        context.rng().restoreState(SplitMix64(request.seedOfGame).saveState())
        tracerOfLudiiRuntime().record(request, "game_seed_applied", outcome = request.seedOfGame.toString())
        game.start(context)
        checkpoint()
        val countOfSetupMoves = context.trial().numMoves()
        val mappingsAtInitialization = mapperOfResult.mappingsOfPlayersToAgents(context)
        val mappingExpectedAtInitialization =
            request.mappingsOfPlayersToAgentsAtInitialization.sortedBy(
                MappingOfPlayerToAgent::numberOfPlayer,
            )
        require(mappingsAtInitialization == mappingExpectedAtInitialization) {
            "The configured initial player-to-agent mapping does not match Ludii's initial state."
        }
        return InitializedTrial(context, countOfSetupMoves, mappingsAtInitialization)
    }

    /**
     * Returns the exact reviewed workload profile that may overlap another Trial in this JVM.
     * Requests outside the matrix remain valid but require exclusive runtime admission.
     */
    internal fun isEligibleForSameJvmConcurrency(request: RequestToExecuteLudiiTrial): Boolean =
        allowExperimentalConcurrentWorkloads && matchingWorkloadProfile(request) != null

    /** Enables prepared catalogue entries only for the workload-certification test suite. */
    internal fun enablePreparedWorkloadProfilesForCertification() {
        includePreparedWorkloadProfilesForCertification = true
    }

    private fun matchingWorkloadProfile(request: RequestToExecuteLudiiTrial): ProfileOfLudiiWorkload? =
        if (includePreparedWorkloadProfilesForCertification) {
            ProfilesOfLudiiWorkloads.matchingForCertification(request)
        } else {
            ProfilesOfLudiiWorkloads.matching(request)
        }

    private fun failedResponse(failure: RuntimeException): ResponseOfLudiiTrialExecution =
        ResponseOfLudiiTrialExecution(
            OutcomeOfLudiiTrialExecution.Failed(
                failure.message ?: failure.javaClass.name,
            ),
        )
}
