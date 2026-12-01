package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiSimulationProbe
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiTimingOfAgent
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
            nameOfGame = first.nameOfGame,
            seed = seed,
            maxActions = maxActions,
            countOfPlayers = first.countOfPlayers,
            gameIsAlternating = first.gameIsAlternating,
            gameIsSimultaneous = first.gameIsSimultaneous,
            gameIsStochastic = first.gameIsStochastic,
            classOfModel = first.classOfModel,
            initialStateHash = first.initialStateHash,
            countOfSetupMoves = first.countOfSetupMoves,
            countOfPlayoutMoves = first.countOfPlayoutMoves,
            countOfTrialMoves = first.countOfTrialMoves,
            mappingsOfPlayersToAgentsAtInitialization = first.mappingsOfPlayersToAgentsAtInitialization,
            mappingsOfPlayersToAgentsAtCompletion = first.mappingsOfPlayersToAgentsAtCompletion,
            durationOfPlayoutInMilliseconds = first.durationOfPlayoutInMilliseconds,
            timingsOfAgents = first.timingsOfAgents,
            moveTraceSerializationRoundTripMatches = first.moveTraceSerializationRoundTripMatches,
            serializedMoveTrace = first.serializedMoveTrace,
            trialOver = first.trialOver,
            numberOfWinningPlayer = first.numberOfWinningPlayer,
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
                    "Each run creates a new Context, restores its SplitMix64 state from the supplied seed, and calls game.start(context).",
                    "The primary trace uses one Phase 0 probe AI per player; each AI owns a java.util.Random stream derived from the experiment seed and player ID.",
                    "The fallback trace supplies a seeded java.util.Random as the final game.playout argument; passing null would use ThreadLocalRandom.current().",
                    "The setup-move count is recorded after game.start; the playout-move count includes only actions added by game.playout.",
                    "For simultaneous games, Game.playout asks each active player agent for a move and applies the collected decisions as one combined move.",
                    "The seeded probe AI prioritizes a legal swap move when one is offered, allowing player-to-agent remapping to be exercised by swap-rule fixtures.",
                    "mappingsOfPlayersToAgentsAtInitialization and mappingsOfPlayersToAgentsAtCompletion map one-based player IDs to the agent slots controlling them; these can change after a swap move.",
                    "serializedMoveTrace uses Ludii Move.toTrialFormat(null); each entry is reconstructed with Move(String) and round-trip checked.",
                    "Playout duration measures the complete game.playout call. Agent timings measure the temporary probe agents, not production AI search cost.",
                    "The standard game.playout model path passes thinkingTime to selectAction and passes -1 for maxIterations and maxDepth; use Model.startNewStep when those limits must be explicit.",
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
            val countOfSetupMoves = context.trial().numMoves()
            val initialStateHash = context.state().stateHash()
            val mappingsOfPlayersToAgentsAtInitialization = mappingsOfPlayersToAgents(context)

            val agents =
                if (useSeededAgents) {
                    (0..game.players().count()).map { ProbeAgentOfSeededRandomness(seed) }.also { created ->
                        for (numberOfPlayer in 1..game.players().count()) {
                            created[numberOfPlayer].initAI(game, numberOfPlayer)
                        }
                    }
                } else {
                    null
                }
            val playoutStartedAt = System.nanoTime()
            game.playout(context, agents, 0.0, null, 0, maxActions, Random(seed))
            val durationOfPlayoutInMilliseconds = (System.nanoTime() - playoutStartedAt) / NANOS_PER_MILLISECOND

            val timingsOfAgents =
                agents
                    ?.filterIsInstance<ProbeAgentOfSeededRandomness>()
                    ?.filter { it.slotOfAgent > 0 }
                    ?.map(ProbeAgentOfSeededRandomness::toDto)
                    .orEmpty()
            val trial = context.trial()
            val status = trial.status()
            val countOfTrialMoves = trial.numMoves()
            val moveTrace = (0 until countOfTrialMoves).map { index -> trial.getMove(index).toString() }
            val serializedMoveTrace =
                (0 until countOfTrialMoves).map { index ->
                    trial.getMove(index).toTrialFormat(null)
                }
            val moveTraceSerializationRoundTripMatches =
                serializedMoveTrace.all { serialized -> Move(serialized).toTrialFormat(null) == serialized }
            ResultOfPlayout(
                version = main.Constants.LUDEME_VERSION,
                nameOfGame = game.name(),
                countOfPlayers = game.players().count(),
                gameIsAlternating = game.isAlternatingMoveGame(),
                gameIsSimultaneous = game.isSimultaneousMoveGame(),
                gameIsStochastic = game.isStochasticGame(),
                classOfModel = context.model().javaClass.name,
                initialStateHash = initialStateHash,
                countOfSetupMoves = countOfSetupMoves,
                countOfPlayoutMoves = countOfTrialMoves - countOfSetupMoves,
                countOfTrialMoves = countOfTrialMoves,
                mappingsOfPlayersToAgentsAtInitialization = mappingsOfPlayersToAgentsAtInitialization,
                mappingsOfPlayersToAgentsAtCompletion = mappingsOfPlayersToAgents(context),
                durationOfPlayoutInMilliseconds = durationOfPlayoutInMilliseconds,
                timingsOfAgents = timingsOfAgents,
                moveTraceSerializationRoundTripMatches = moveTraceSerializationRoundTripMatches,
                serializedMoveTrace = serializedMoveTrace,
                trialOver = trial.over(),
                numberOfWinningPlayer = status?.winner(),
                endType = status?.endType()?.toString(),
                ranking = trial.ranking()?.toList() ?: emptyList(),
                moveTrace = moveTrace,
            )
        }

    private fun mappingsOfPlayersToAgents(context: Context): List<Int> =
        (1..context.game().players().count()).map(context.state()::playerToAgent)

    /** A seeded AI adapter used only to test Ludii's public AI contract. */
    private class ProbeAgentOfSeededRandomness(
        private val seed: Long,
    ) : AI() {
        var slotOfAgent: Int = 0
            private set
        private var random = Random(seed)
        private var countOfDecisions = 0
        private var totalThinkingTimeNanos = 0L

        fun toDto(): DtoOfLudiiTimingOfAgent =
            DtoOfLudiiTimingOfAgent(
                slotOfAgent = slotOfAgent,
                countOfDecisions = countOfDecisions,
                totalThinkingTimeInMilliseconds = totalThinkingTimeNanos / NANOS_PER_MILLISECOND,
                averageThinkingTimeInMilliseconds =
                    if (countOfDecisions ==
                        0
                    ) {
                        0.0
                    } else {
                        totalThinkingTimeNanos.toDouble() / countOfDecisions / NANOS_PER_MILLISECOND
                    },
            )

        override fun initAI(
            game: game.Game,
            playerID: Int,
        ) {
            slotOfAgent = playerID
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
            countOfDecisions++
            val allLegalMoves = game.moves(context).moves()
            val legalMoves =
                if (game.isAlternatingMoveGame()) {
                    allLegalMoves.toList()
                } else {
                    allLegalMoves.filter { it.mover() == slotOfAgent }
                }
            require(legalMoves.isNotEmpty()) { "Ludii supplied no legal moves for agent slot $slotOfAgent." }
            val selectedMove = legalMoves.firstOrNull(Move::isSwap) ?: legalMoves[random.nextInt(legalMoves.size)]
            totalThinkingTimeNanos += System.nanoTime() - startedAt
            return selectedMove
        }
    }

    private data class ResultOfPlayout(
        val version: String,
        val nameOfGame: String,
        val countOfPlayers: Int,
        val gameIsAlternating: Boolean,
        val gameIsSimultaneous: Boolean,
        val gameIsStochastic: Boolean,
        val classOfModel: String,
        val initialStateHash: Long,
        val countOfSetupMoves: Int,
        val countOfPlayoutMoves: Int,
        val countOfTrialMoves: Int,
        val mappingsOfPlayersToAgentsAtInitialization: List<Int>,
        val mappingsOfPlayersToAgentsAtCompletion: List<Int>,
        val durationOfPlayoutInMilliseconds: Long,
        val timingsOfAgents: List<DtoOfLudiiTimingOfAgent>,
        val moveTraceSerializationRoundTripMatches: Boolean,
        val serializedMoveTrace: List<String>,
        val trialOver: Boolean,
        val numberOfWinningPlayer: Int?,
        val endType: String?,
        val ranking: List<Double>,
        val moveTrace: List<String>,
    ) {
        fun matches(other: ResultOfPlayout): Boolean =
            initialStateHash == other.initialStateHash &&
                countOfSetupMoves == other.countOfSetupMoves &&
                countOfPlayoutMoves == other.countOfPlayoutMoves &&
                countOfTrialMoves == other.countOfTrialMoves &&
                mappingsOfPlayersToAgentsAtInitialization == other.mappingsOfPlayersToAgentsAtInitialization &&
                mappingsOfPlayersToAgentsAtCompletion == other.mappingsOfPlayersToAgentsAtCompletion &&
                serializedMoveTrace == other.serializedMoveTrace &&
                moveTraceSerializationRoundTripMatches == other.moveTraceSerializationRoundTripMatches &&
                moveTrace == other.moveTrace &&
                trialOver == other.trialOver &&
                numberOfWinningPlayer == other.numberOfWinningPlayer &&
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
