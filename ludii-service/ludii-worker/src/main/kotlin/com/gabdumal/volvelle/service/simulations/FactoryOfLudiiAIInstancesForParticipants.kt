package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.DecisionOfParticipant
import com.gabdumal.volvelle.transport.simulations.dto.ParticipantForTrial
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import other.AI
import other.context.Context
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

/** Creates one isolated Ludii AI instance per configured participant and owns its cleanup. */
internal class FactoryOfLudiiAIInstancesForParticipants(
    private val createAIInstanceOfRegisteredAgentStrategy: (String) -> AI?,
) {
    fun createRuntimeOfAIInstancesForLudiiTrial(
        requestOfLudiiTrial: RequestToExecuteLudiiTrial,
        gameOfLudiiTrial: game.Game,
        checkpoint: () -> Unit = {},
    ): RuntimeOfAIInstancesForLudiiTrial {
        val metricsByParticipantNumber =
            requestOfLudiiTrial.participants.associate { participant ->
                participant.numberOfParticipant.toInt() to MetricsOfParticipantInTrial()
            }
        val countOfParticipants = requestOfLudiiTrial.participants.size
        val runtimeOfAIInstancesForLudiiTrial =
            RuntimeOfAIInstancesForLudiiTrial(
                aiInstancesByParticipantNumber = MutableList<AI?>(countOfParticipants + 1) { null },
                maxSecondsPerMoveByParticipantNumber = DoubleArray(countOfParticipants + 1),
                metricsByParticipantNumber = metricsByParticipantNumber,
            )

        val failureOfAIInitialization =
            runCatching {
                requestOfLudiiTrial.participants.forEach { participant ->
                    checkpoint()
                    val numberOfParticipant = participant.numberOfParticipant.toInt()
                    val aiInstanceOfParticipant =
                        createAdapterOfLudiiAIInstanceForParticipant(
                            participant,
                            metricsByParticipantNumber.getValue(numberOfParticipant),
                            runtimeOfAIInstancesForLudiiTrial,
                        )
                    runtimeOfAIInstancesForLudiiTrial.aiInstancesByParticipantNumber[numberOfParticipant] =
                        aiInstanceOfParticipant
                    aiInstanceOfParticipant.initIfNeeded(gameOfLudiiTrial, numberOfParticipant)
                    runtimeOfAIInstancesForLudiiTrial.maxSecondsPerMoveByParticipantNumber[
                        numberOfParticipant,
                    ] = aiInstanceOfParticipant.maxSecondsPerMoveOfAIInstance
                    checkpoint()
                }
            }.exceptionOrNull()

        if (failureOfAIInitialization != null) {
            closeRuntimeOfAIInstancesForLudiiTrial(runtimeOfAIInstancesForLudiiTrial, failureOfAIInitialization)
            throw failureOfAIInitialization
        }

        return runtimeOfAIInstancesForLudiiTrial
    }

    fun closeRuntimeOfAIInstancesForLudiiTrial(
        runtimeOfAIInstancesForLudiiTrial: RuntimeOfAIInstancesForLudiiTrial,
        failureOfTrial: Throwable?,
    ) {
        var failureOfAICleanup: Throwable? = null
        val aiInstancesByParticipantNumber =
            runtimeOfAIInstancesForLudiiTrial.aiInstancesByParticipantNumber
        for (numberOfParticipantToClose in aiInstancesByParticipantNumber.lastIndex downTo 1) {
            val aiInstanceOfParticipant =
                aiInstancesByParticipantNumber[numberOfParticipantToClose] ?: continue
            runCatching { aiInstanceOfParticipant.closeAI() }
                .exceptionOrNull()
                ?.let { failureOfAIInstanceCleanup ->
                    val previousFailureOfAICleanup = failureOfAICleanup
                    if (previousFailureOfAICleanup == null) {
                        failureOfAICleanup = failureOfAIInstanceCleanup
                    } else if (previousFailureOfAICleanup !== failureOfAIInstanceCleanup) {
                        previousFailureOfAICleanup.addSuppressed(failureOfAIInstanceCleanup)
                    }
                }
            aiInstancesByParticipantNumber[numberOfParticipantToClose] = null
        }

        val finalFailureOfAICleanup = failureOfAICleanup ?: return
        if (failureOfTrial != null) {
            if (failureOfTrial !== finalFailureOfAICleanup) {
                failureOfTrial.addSuppressed(finalFailureOfAICleanup)
            }
        } else {
            throw IllegalStateException(
                "Ludii could not close all AI instances for Participants.",
                finalFailureOfAICleanup,
            )
        }
    }

    private fun createAdapterOfLudiiAIInstanceForParticipant(
        participant: ParticipantForTrial,
        metricsOfParticipant: MetricsOfParticipantInTrial,
        runtimeOfAIInstancesForLudiiTrial: RuntimeOfAIInstancesForLudiiTrial,
    ): AdapterOfLudiiAIInstanceForParticipant {
        val aiInstanceOfRegisteredAgentStrategy =
            requireNotNull(createAIInstanceOfRegisteredAgentStrategy(participant.registeredAgentStrategyName)) {
                "Ludii no longer registers strategy '${participant.registeredAgentStrategyName}'."
            }
        return AdapterOfLudiiAIInstanceForParticipant(
            participant,
            aiInstanceOfRegisteredAgentStrategy,
            metricsOfParticipant,
            runtimeOfAIInstancesForLudiiTrial,
        )
    }
}

/** Metrics and decision history belong to one Participant in one Trial. */
internal class MetricsOfParticipantInTrial {
    val totalThinkingTimeInNanoseconds = AtomicLong(0L)
    val decisionsOfParticipant = ConcurrentLinkedQueue<DecisionOfParticipant>()
}

internal class RuntimeOfAIInstancesForLudiiTrial(
    val aiInstancesByParticipantNumber: MutableList<AI?>,
    val maxSecondsPerMoveByParticipantNumber: DoubleArray,
    val metricsByParticipantNumber: Map<Int, MetricsOfParticipantInTrial>,
) {
    private val nextDecisionIndexOfTrial = AtomicLong(0L)
    private val failureDuringAgentDecision = AtomicReference<Throwable?>(null)

    fun recordFailureDuringAgentDecision(failure: Throwable) {
        failureDuringAgentDecision.compareAndSet(null, failure)
    }

    fun failureDuringAgentDecision(): Throwable? = failureDuringAgentDecision.get()

    fun recordDecisionOfParticipant(
        numberOfParticipant: Int,
        numberOfPlayer: Int,
        contextOfLudiiTrial: Context,
    ) {
        val decisionIndex = nextDecisionIndexOfTrial.getAndIncrement()
        val metricsOfParticipant =
            requireNotNull(metricsByParticipantNumber[numberOfParticipant]) {
                "Ludii requested an unconfigured Participant: $numberOfParticipant."
            }
        metricsOfParticipant.decisionsOfParticipant.add(
            DecisionOfParticipant(
                decisionIndex = decisionIndex,
                moveIndex = contextOfLudiiTrial.trial().numMoves().toLong(),
                numberOfPlayer = numberOfPlayer.toLong(),
                numberOfParticipant = numberOfParticipant.toLong(),
            ),
        )
    }

    fun decisionsOfParticipants(): List<DecisionOfParticipant> =
        metricsByParticipantNumber.values
            .flatMap { it.decisionsOfParticipant.toList() }
            .sortedBy(DecisionOfParticipant::decisionIndex)
}

private class AdapterOfLudiiAIInstanceForParticipant(
    participant: ParticipantForTrial,
    private val aiInstanceOfRegisteredAgentStrategy: AI,
    private val metricsOfParticipant: MetricsOfParticipantInTrial,
    private val runtimeOfAIInstancesForLudiiTrial: RuntimeOfAIInstancesForLudiiTrial,
) : AI() {
    private val isClosed = AtomicBoolean(false)
    private val numberOfParticipant = participant.numberOfParticipant.toInt()

    init {
        setWantsCheatRNG(aiInstanceOfRegisteredAgentStrategy.wantsCheatRNG())
    }

    override fun setWantsCheatRNG(value: Boolean) {
        super.setWantsCheatRNG(value)
        aiInstanceOfRegisteredAgentStrategy.setWantsCheatRNG(value)
    }

    val maxSecondsPerMoveOfAIInstance: Double
        get() = aiInstanceOfRegisteredAgentStrategy.maxSecondsPerMove()

    override fun initAI(
        gameOfLudiiTrial: game.Game,
        playerID: Int,
    ) {
        aiInstanceOfRegisteredAgentStrategy.initIfNeeded(gameOfLudiiTrial, playerID)
        setWantsCheatRNG(aiInstanceOfRegisteredAgentStrategy.wantsCheatRNG())
    }

    override fun selectAction(
        gameOfLudiiTrial: game.Game,
        context: Context,
        maxSeconds: Double,
        maxIterations: Int,
        maxDepth: Int,
    ): other.move.Move =
        runCatching {
            val numberOfPlayer =
                MapperOfPlayerToParticipantInLudii.numberOfPlayerForParticipant(
                    context,
                    numberOfParticipant,
                )
            runtimeOfAIInstancesForLudiiTrial.recordDecisionOfParticipant(
                numberOfParticipant,
                numberOfPlayer,
                context,
            )
            val startedAtInNanoseconds = System.nanoTime()
            try {
                aiInstanceOfRegisteredAgentStrategy.selectAction(
                    gameOfLudiiTrial,
                    context,
                    maxSeconds,
                    maxIterations,
                    maxDepth,
                )
            } finally {
                metricsOfParticipant.totalThinkingTimeInNanoseconds.addAndGet(
                    System.nanoTime() - startedAtInNanoseconds,
                )
            }
        }.onFailure(runtimeOfAIInstancesForLudiiTrial::recordFailureDuringAgentDecision)
            .getOrThrow()

    override fun setWantsInterrupt(value: Boolean) {
        super.setWantsInterrupt(value)
        aiInstanceOfRegisteredAgentStrategy.setWantsInterrupt(value)
    }

    override fun closeAI() {
        if (isClosed.compareAndSet(false, true)) {
            aiInstanceOfRegisteredAgentStrategy.closeAI()
        }
    }
}
