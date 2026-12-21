package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfLudiiOperation
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.executeLudiiOperation
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import other.AI
import other.context.Context
import other.trial.Trial
import utils.AIRegistry

/** Loads and executes one Ludii trial. Scheduling, persistence, and concurrency belong to Rust. */
class ExecutorOfLudiiTrial(
    private val loaderOfLudiiGame: LoaderOfLudiiGame,
    createAIInstanceOfRegisteredAgentStrategy: (String) -> AI? = { registeredAgentStrategyName ->
        AIRegistry.fromRegistry(registeredAgentStrategyName)
    },
) {
    private val validatorOfLudiiTrialRequest =
        ValidatorOfLudiiTrialRequest(
            actualLudiiVersion = { main.Constants.LUDEME_VERSION },
            actualJavaVersion = { System.getProperty("java.version") },
        )
    private val factoryOfLudiiAIInstancesForParticipants =
        FactoryOfLudiiAIInstancesForParticipants(createAIInstanceOfRegisteredAgentStrategy)
    private val executorOfLudiiTrialPlayback = ExecutorOfLudiiTrialPlayback()
    private val mapperOfLudiiTrialResult = MapperOfLudiiTrialResult()

    fun execute(
        requestOfLudiiTrial: RequestToExecuteLudiiTrial,
        checkpoint: () -> Unit = {},
    ): ResponseOfLudiiTrialExecution =
        try {
            executeLudiiOperation("execute a trial") {
                executeTrial(requestOfLudiiTrial, checkpoint)
            }
        } catch (failure: ExceptionOfLudiiOperation) {
            responseOfFailedLudiiTrialExecution(failure)
        }

    private fun executeTrial(
        requestOfLudiiTrial: RequestToExecuteLudiiTrial,
        checkpoint: () -> Unit,
    ): ResponseOfLudiiTrialExecution {
        checkpoint()
        validatorOfLudiiTrialRequest.validateRuntimeVersions(requestOfLudiiTrial)
        return loaderOfLudiiGame.withMaterializedSource(requestOfLudiiTrial.contentOfSource) { file ->
            checkpoint()
            val gameOfLudiiTrial = loaderOfLudiiGame.loadConfigured(file, requestOfLudiiTrial.selections)
            val countOfPlayers = gameOfLudiiTrial.players().count()
            validatorOfLudiiTrialRequest.validateRequest(requestOfLudiiTrial, countOfPlayers)
            val trialAfterInitialization = initializeTrial(gameOfLudiiTrial, checkpoint)
            checkpoint()

            val runtimeOfAIInstancesForLudiiTrial =
                factoryOfLudiiAIInstancesForParticipants.createRuntimeOfAIInstancesForLudiiTrial(
                    requestOfLudiiTrial,
                    gameOfLudiiTrial,
                    checkpoint,
                )
            val outcomeOfLudiiTrialExecution =
                runCatching {
                    val playbackOfLudiiTrial =
                        executorOfLudiiTrialPlayback.execute(
                            contextOfLudiiTrial = trialAfterInitialization.contextOfLudiiTrial,
                            countOfPlayers = countOfPlayers,
                            countOfSetupMoves = trialAfterInitialization.countOfSetupMoves,
                            runtimeOfAIInstancesForLudiiTrial = runtimeOfAIInstancesForLudiiTrial,
                            maxTurnsPerPlayer = requestOfLudiiTrial.maxTurnsPerPlayer,
                            checkpoint = checkpoint,
                        )
                    checkpoint()
                    mapperOfLudiiTrialResult.createOutcomeOfLudiiTrial(
                        trialAfterInitialization,
                        runtimeOfAIInstancesForLudiiTrial,
                        playbackOfLudiiTrial,
                        countOfPlayers,
                    )
                }

            try {
                ResponseOfLudiiTrialExecution(outcomeOfLudiiTrialExecution.getOrThrow())
            } finally {
                factoryOfLudiiAIInstancesForParticipants.closeRuntimeOfAIInstancesForLudiiTrial(
                    runtimeOfAIInstancesForLudiiTrial,
                    outcomeOfLudiiTrialExecution.exceptionOrNull(),
                )
            }
        }
    }

    private fun initializeTrial(
        gameOfLudiiTrial: game.Game,
        checkpoint: () -> Unit,
    ): TrialAfterInitialization {
        checkpoint()
        val contextOfLudiiTrial = Context(gameOfLudiiTrial, Trial(gameOfLudiiTrial))
        gameOfLudiiTrial.start(contextOfLudiiTrial)
        checkpoint()

        val mappingsOfPlayersToParticipantsAtInitialization =
            mapperOfLudiiTrialResult.mappingsOfPlayersToParticipants(contextOfLudiiTrial)
        return TrialAfterInitialization(
            contextOfLudiiTrial = contextOfLudiiTrial,
            countOfSetupMoves = contextOfLudiiTrial.trial().numMoves(),
            mappingsOfPlayersToParticipants = mappingsOfPlayersToParticipantsAtInitialization,
        )
    }

    private fun responseOfFailedLudiiTrialExecution(
        failureOfLudiiOperation: ExceptionOfLudiiOperation,
    ): ResponseOfLudiiTrialExecution =
        ResponseOfLudiiTrialExecution(
            OutcomeOfLudiiTrialExecution.Failed(
                failureOfLudiiOperation.message ?: failureOfLudiiOperation.javaClass.name,
            ),
        )
}
