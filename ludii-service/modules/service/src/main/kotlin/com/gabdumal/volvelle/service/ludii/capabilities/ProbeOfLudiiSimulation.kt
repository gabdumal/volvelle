package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentTiming
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiSimulationProbe
import com.gabdumal.volvelle.transport.ludii.dto.RequestToProbeLudiiSimulation
import org.apache.commons.rng.core.source64.SplitMix64
import other.AI
import other.context.Context
import other.move.Move
import other.trial.Trial
import java.util.Random

/** Executes real Ludii 1.3.14 playouts to verify game modes, Trial results, and seed surfaces. */
class ProbeOfLudiiSimulation(
    private val loader: LoaderOfLudiiGame,
    private val inspector: InspectorOfLudiiCapabilities = InspectorOfLudiiCapabilities(),
) {
    fun probe(request: RequestToProbeLudiiSimulation): DtoOfLudiiSimulationProbe {
        val source =
            request.contentOfSource
                ?.takeIf(String::isNotBlank)
                ?: throw IllegalArgumentException("contentOfSource is required and must contain a .lud description.")
        val seed =
            request.seed ?: throw IllegalArgumentException("seed is required for the Phase 0 reproducibility probe.")
        val maxActions = request.maxActions ?: DEFAULT_MAX_ACTIONS
        require(maxActions in 1..MAX_MAX_ACTIONS) {
            "maxActions must be between 1 and $MAX_MAX_ACTIONS."
        }

        val compatibleAgents = compatibleAgentsFor(source)
        val secondSeed = nextSeed(seed)
        val first = play(source, seed, maxActions, useSeededAgents = true)
        val second = play(source, seed, maxActions, useSeededAgents = true)
        val firstFallback = play(source, seed, maxActions, useSeededAgents = false)
        val secondFallback = play(source, seed, maxActions, useSeededAgents = false)
        val differentSeed = play(source, secondSeed, maxActions, useSeededAgents = true)
        val differentSeedFallback = play(source, secondSeed, maxActions, useSeededAgents = false)

        return DtoOfLudiiSimulationProbe(
            version = first.version,
            gameName = first.gameName,
            seed = seed,
            maxActions = maxActions,
            playerCount = first.playerCount,
            gameIsAlternating = first.gameIsAlternating,
            gameIsSimultaneous = first.gameIsSimultaneous,
            gameIsStochastic = first.gameIsStochastic,
            modelClass = first.modelClass,
            initialStateHash = first.initialStateHash,
            setupMoveCount = first.setupMoveCount,
            playoutMoveCount = first.playoutMoveCount,
            trialMoveCount = first.trialMoveCount,
            initialPlayerToAgent = first.initialPlayerToAgent,
            finalPlayerToAgent = first.finalPlayerToAgent,
            playoutDurationMillis = first.playoutDurationMillis,
            agentTimings = first.agentTimings,
            moveTraceSerializationRoundTripMatches = first.moveTraceSerializationRoundTripMatches,
            serializedMoveTrace = first.serializedMoveTrace,
            trialOver = first.trialOver,
            winner = first.winner,
            endType = first.endType,
            ranking = first.ranking,
            moveTrace = first.moveTrace,
            compatibleAgents = compatibleAgents,
            sameSeedInitialStateMatches = first.initialStateHash == second.initialStateHash,
            differentSeedChangesInitialState = first.initialStateHash != differentSeed.initialStateHash,
            sameSeedReplayMatches = first.matches(second),
            differentSeedChangesTrace = first.moveTrace != differentSeed.moveTrace,
            uniformRandomFallbackReplayMatches = firstFallback.matches(secondFallback),
            differentSeedChangesFallbackTrace = firstFallback.moveTrace != differentSeedFallback.moveTrace,
            contextRngCanBeSeeded = true,
            playoutRandomCanBeSeeded = true,
            notes =
                listOf(
                    "Each run creates a new Context, restores its SplitMix64 state from the supplied seed, and calls Game.start(context).",
                    "The primary trace uses one Phase 0 probe AI per player; each AI owns a java.util.Random stream derived from the experiment seed and player ID.",
                    "The fallback trace supplies a seeded java.util.Random as the final Game.playout argument; passing null would use ThreadLocalRandom.current().",
                    "setupMoveCount is the number of Trial moves already recorded after Game.start; playoutMoveCount counts only actions added by Game.playout.",
                    "For simultaneous games, Game.playout asks each active player agent for a move and applies the collected decisions as one combined move.",
                    "The seeded probe AI prioritizes a legal swap move when one is offered, allowing player-to-agent remapping to be exercised by swap-rule fixtures.",
                    "initialPlayerToAgent and finalPlayerToAgent map one-based player IDs to the agent slots controlling them; these can change after a swap move.",
                    "serializedMoveTrace uses Ludii Move.toTrialFormat(null); each entry is reconstructed with Move(String) and round-trip checked.",
                    "playoutDurationMillis measures the complete Game.playout call; agentTimings measure time spent inside the temporary probe agents, not an estimate of production AI search cost.",
                    "The standard Game.playout model path passes thinkingTime to selectAction and passes -1 for maxIterations and maxDepth; use Model.startNewStep when those limits must be explicit.",
                    "A same-seed trace match proves replay only for this game and execution path; it does not prove built-in search agents or every Ludii RNG source are seedable.",
                    "The different-seed fields compare the supplied seed with a distinct adjacent seed; distinct seeds can legitimately generate the same trace by chance.",
                ),
        )
    }

    private fun compatibleAgentsFor(source: String): List<com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiClass> =
        loader.withMaterializedSource(source) { file ->
            val game = loader.loadDefault(file)
            inspector.inspect(game).discoveredAgents.filter { agent ->
                agent.isAbstract == false &&
                    agent.hasPublicNoArgumentConstructor == true &&
                    agent.supportsGame == true
            }
        }

    private fun play(
        source: String,
        seed: Long,
        maxActions: Int,
        useSeededAgents: Boolean,
    ): ResultOfPlayout =
        loader.withMaterializedSource(source) { file ->
            val game = loader.loadDefault(file)
            val context = Context(game, Trial(game))
            context.rng().restoreState(SplitMix64(seed).saveState())
            game.start(context)
            val setupMoveCount = context.trial().numMoves()
            val initialStateHash = context.state().stateHash()
            val initialPlayerToAgent = playerToAgentMapping(context)

            val agents =
                if (useSeededAgents) {
                    (0..game.players().count()).map { ProbeAgentOfSeededRandomness(seed) }.also { created ->
                        for (playerId in 1..game.players().count()) created[playerId].initAI(game, playerId)
                    }
                } else {
                    null
                }
            val playoutStartedAt = System.nanoTime()
            game.playout(context, agents, 0.0, null, 0, maxActions, Random(seed))
            val playoutDurationMillis = (System.nanoTime() - playoutStartedAt) / NANOS_PER_MILLISECOND

            val agentTimings =
                agents
                    ?.filterIsInstance<ProbeAgentOfSeededRandomness>()
                    ?.filter { it.agentSlot > 0 }
                    ?.map(ProbeAgentOfSeededRandomness::toDto)
                    .orEmpty()
            val trial = context.trial()
            val status = trial.status()
            val trialMoveCount = trial.numMoves()
            val moveTrace = (0 until trialMoveCount).map { index -> trial.getMove(index).toString() }
            val serializedMoveTrace = (0 until trialMoveCount).map { index -> trial.getMove(index).toTrialFormat(null) }
            val moveTraceSerializationRoundTripMatches =
                serializedMoveTrace.all { serialized -> Move(serialized).toTrialFormat(null) == serialized }
            ResultOfPlayout(
                version = main.Constants.LUDEME_VERSION,
                gameName = game.name(),
                playerCount = game.players().count(),
                gameIsAlternating = game.isAlternatingMoveGame(),
                gameIsSimultaneous = game.isSimultaneousMoveGame(),
                gameIsStochastic = game.isStochasticGame(),
                modelClass = context.model().javaClass.name,
                initialStateHash = initialStateHash,
                setupMoveCount = setupMoveCount,
                playoutMoveCount = trialMoveCount - setupMoveCount,
                trialMoveCount = trialMoveCount,
                initialPlayerToAgent = initialPlayerToAgent,
                finalPlayerToAgent = playerToAgentMapping(context),
                playoutDurationMillis = playoutDurationMillis,
                agentTimings = agentTimings,
                moveTraceSerializationRoundTripMatches = moveTraceSerializationRoundTripMatches,
                serializedMoveTrace = serializedMoveTrace,
                trialOver = trial.over(),
                winner = status?.winner(),
                endType = status?.endType()?.toString(),
                ranking = trial.ranking()?.toList() ?: emptyList(),
                moveTrace = moveTrace,
            )
        }

    private fun playerToAgentMapping(context: Context): List<Int> =
        (1..context.game().players().count()).map(context.state()::playerToAgent)

    /** A seeded AI adapter used only to test Ludii's public AI contract. */
    private class ProbeAgentOfSeededRandomness(
        private val seed: Long,
    ) : AI() {
        var agentSlot: Int = 0
            private set
        private var random = Random(seed)
        private var decisionCount = 0
        private var totalThinkingTimeNanos = 0L

        fun toDto(): DtoOfLudiiAgentTiming =
            DtoOfLudiiAgentTiming(
                agentSlot = agentSlot,
                decisionCount = decisionCount,
                totalThinkingTimeMillis = totalThinkingTimeNanos / NANOS_PER_MILLISECOND,
                averageThinkingTimeMillis =
                    if (decisionCount ==
                        0
                    ) {
                        0.0
                    } else {
                        totalThinkingTimeNanos.toDouble() / decisionCount / NANOS_PER_MILLISECOND
                    },
            )

        override fun initAI(
            game: game.Game,
            playerID: Int,
        ) {
            agentSlot = playerID
            random = Random(seed xor (playerID.toLong() * PLAYER_SEED_MIX))
        }

        override fun selectAction(
            game: game.Game,
            context: Context,
            maxSeconds: Double,
            maxIterations: Int,
            maxDepth: Int,
        ): Move {
            val startedAt = System.nanoTime()
            decisionCount++
            val allLegalMoves = game.moves(context).moves()
            val legalMoves =
                if (game.isAlternatingMoveGame()) {
                    allLegalMoves.toList()
                } else {
                    allLegalMoves.filter { it.mover() == agentSlot }
                }
            require(legalMoves.isNotEmpty()) { "Ludii supplied no legal moves for agent slot $agentSlot." }
            val selectedMove = legalMoves.firstOrNull(Move::isSwap) ?: legalMoves[random.nextInt(legalMoves.size)]
            totalThinkingTimeNanos += System.nanoTime() - startedAt
            return selectedMove
        }
    }

    private data class ResultOfPlayout(
        val version: String,
        val gameName: String,
        val playerCount: Int,
        val gameIsAlternating: Boolean,
        val gameIsSimultaneous: Boolean,
        val gameIsStochastic: Boolean,
        val modelClass: String,
        val initialStateHash: Long,
        val setupMoveCount: Int,
        val playoutMoveCount: Int,
        val trialMoveCount: Int,
        val initialPlayerToAgent: List<Int>,
        val finalPlayerToAgent: List<Int>,
        val playoutDurationMillis: Long,
        val agentTimings: List<DtoOfLudiiAgentTiming>,
        val moveTraceSerializationRoundTripMatches: Boolean,
        val serializedMoveTrace: List<String>,
        val trialOver: Boolean,
        val winner: Int?,
        val endType: String?,
        val ranking: List<Double>,
        val moveTrace: List<String>,
    ) {
        fun matches(other: ResultOfPlayout): Boolean =
            initialStateHash == other.initialStateHash &&
                setupMoveCount == other.setupMoveCount &&
                playoutMoveCount == other.playoutMoveCount &&
                trialMoveCount == other.trialMoveCount &&
                initialPlayerToAgent == other.initialPlayerToAgent &&
                finalPlayerToAgent == other.finalPlayerToAgent &&
                serializedMoveTrace == other.serializedMoveTrace &&
                moveTraceSerializationRoundTripMatches == other.moveTraceSerializationRoundTripMatches &&
                moveTrace == other.moveTrace &&
                trialOver == other.trialOver &&
                winner == other.winner &&
                endType == other.endType &&
                ranking == other.ranking
    }

    private fun nextSeed(seed: Long): Long = if (seed == Long.MAX_VALUE) Long.MIN_VALUE else seed + 1L

    private companion object {
        const val DEFAULT_MAX_ACTIONS = 1_000
        const val MAX_MAX_ACTIONS = 100_000
        const val PLAYER_SEED_MIX = -7046029254386353131L
        const val NANOS_PER_MILLISECOND = 1_000_000L
    }
}
