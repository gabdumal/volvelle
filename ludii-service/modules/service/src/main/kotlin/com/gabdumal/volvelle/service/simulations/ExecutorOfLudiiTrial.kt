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

/**
 * Loads and executes exactly one Ludii trial. It owns no queue, lifecycle, or persistence.
 * Registered Ludii AIs currently expose no supported seed setter; their child seeds are
 * carried for future adapters but cannot control ThreadLocalRandom-backed strategies.
 */
class ExecutorOfLudiiTrial(
    private val loader: LoaderOfLudiiGame,
    resolveAgent: (String) -> AI? = { registeredName -> AIRegistry.fromRegistry(registeredName) },
) {
    private val validator =
        ValidatorOfLudiiTrialRequest(
            actualLudiiVersion = { main.Constants.LUDEME_VERSION },
            actualJavaVersion = { System.getProperty("java.version") },
        )
    private val factoryOfAgents = FactoryOfLudiiTrialAgents(resolveAgent)
    private val executorOfPlayback = ExecutorOfLudiiTrialPlayback()
    private val mapperOfResult = MapperOfLudiiTrialResult()

    fun execute(request: RequestToExecuteLudiiTrial): ResponseOfLudiiTrialExecution =
        try {
            ResponseOfLudiiTrialExecution(executeOne(request))
        } catch (failure: IllegalArgumentException) {
            failedResponse(failure)
        } catch (failure: IllegalStateException) {
            failedResponse(failure)
        } catch (failure: SecurityException) {
            failedResponse(failure)
        } catch (failure: ExceptionOfSourceMaterialization) {
            failedResponse(failure)
        }

    private fun executeOne(request: RequestToExecuteLudiiTrial): OutcomeOfLudiiTrialExecution {
        validator.validateRuntimeVersions(request)
        return loader.withMaterializedSource(request.contentOfSource) { file ->
            val game = loader.loadConfigured(file, request.selections)
            val countOfPlayers = game.players().count()
            validator.validateRequest(request, countOfPlayers)
            val initializedTrial = initializeTrial(request, game)
            val agents = factoryOfAgents.initialize(request, game, countOfPlayers)
            val outcome =
                runCatching {
                    val playback =
                        executorOfPlayback.execute(
                            game = game,
                            context = initializedTrial.context,
                            countOfPlayers = countOfPlayers,
                            agents = agents,
                            maxTurnsPerPlayer = request.maxTurnsPerPlayer?.toInt(),
                        )
                    mapperOfResult.createOutcome(initializedTrial, agents, playback, countOfPlayers)
                }
            try {
                outcome.getOrThrow()
            } finally {
                factoryOfAgents.close(agents, outcome.exceptionOrNull())
            }
        }
    }

    private fun initializeTrial(
        request: RequestToExecuteLudiiTrial,
        game: game.Game,
    ): InitializedTrial {
        val context = Context(game, Trial(game))
        context.rng().restoreState(SplitMix64(request.seedOfGame).saveState())
        game.start(context)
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

    private fun failedResponse(failure: RuntimeException): ResponseOfLudiiTrialExecution =
        ResponseOfLudiiTrialExecution(
            OutcomeOfLudiiTrialExecution.Failed(
                failure.message ?: failure.javaClass.name,
            ),
        )
}
