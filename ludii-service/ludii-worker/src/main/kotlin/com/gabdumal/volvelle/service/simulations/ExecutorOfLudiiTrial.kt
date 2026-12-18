package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfLudiiOperation
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import org.apache.commons.rng.core.source64.SplitMix64
import other.AI
import other.context.Context
import other.trial.Trial
import utils.AIRegistry

/** Loads and executes one Ludii Trial. Scheduling, persistence, and concurrency belong to Rust. */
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

    fun execute(
        request: RequestToExecuteLudiiTrial,
        checkpoint: () -> Unit = {},
    ): ResponseOfLudiiTrialExecution =
        try {
            executeLudiiOperation("execute a Trial") {
                executeTrial(request, checkpoint)
            }
        } catch (failure: ExceptionOfLudiiOperation) {
            failedResponse(failure)
        }

    private fun executeTrial(
        request: RequestToExecuteLudiiTrial,
        checkpoint: () -> Unit,
    ): ResponseOfLudiiTrialExecution {
        checkpoint()
        validator.validateRuntimeVersions(request)
        return loader.withMaterializedSource(request.contentOfSource) { file ->
            checkpoint()
            val game = loader.loadConfigured(file, request.selections)
            val countOfPlayers = game.players().count()
            validator.validateRequest(request, countOfPlayers)
            val initializedTrial = initializeTrial(request, game, checkpoint)
            checkpoint()

            val agents = factoryOfAgents.initialize(request, game, countOfPlayers, checkpoint)
            val outcome =
                runCatching {
                    val playback =
                        executorOfPlayback.execute(
                            game = game,
                            context = initializedTrial.context,
                            countOfPlayers = countOfPlayers,
                            agents = agents,
                            maxTurnsPerPlayer = request.maxTurnsPerPlayer,
                            checkpoint = checkpoint,
                        )
                    checkpoint()
                    mapperOfResult.createOutcome(initializedTrial, agents, playback, countOfPlayers)
                }

            try {
                ResponseOfLudiiTrialExecution(outcome.getOrThrow())
            } finally {
                factoryOfAgents.close(agents, outcome.exceptionOrNull())
            }
        }
    }

    private fun initializeTrial(
        request: RequestToExecuteLudiiTrial,
        game: game.Game,
        checkpoint: () -> Unit,
    ): InitializedTrial {
        checkpoint()
        val context = Context(game, Trial(game))
        context.rng().restoreState(SplitMix64(request.seedOfGame).saveState())
        game.start(context)
        checkpoint()

        val mappingsAtInitialization = mapperOfResult.mappingsOfPlayersToAgents(context)
        val expectedMappings =
            request.mappingsOfPlayersToAgentsAtInitialization.sortedBy(
                MappingOfPlayerToAgent::numberOfPlayer,
            )
        require(mappingsAtInitialization == expectedMappings) {
            "The configured initial player-to-agent mapping does not match Ludii's initial state."
        }
        return InitializedTrial(
            context = context,
            countOfSetupMoves = context.trial().numMoves(),
            mappingsAtInitialization = mappingsAtInitialization,
        )
    }

    private fun failedResponse(failure: ExceptionOfLudiiOperation): ResponseOfLudiiTrialExecution =
        ResponseOfLudiiTrialExecution(
            OutcomeOfLudiiTrialExecution.Failed(failure.message ?: failure.javaClass.name),
        )
}
