package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.DecisionOfParticipant
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfParticipant
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe

class TestOfLudiiTrialResultMapper :
    FunSpec({
        val mapper = MapperOfLudiiTrialResult()

        test("does not expose a ranking for an unfinished trial") {
            mapper
                .createRankingOfPlayers(
                    isTrialOver = false,
                    rankingValues = listOf(1.0, 2.0),
                    countOfPlayers = 2,
                ).shouldBeEmpty()
        }

        test("normalizes the uninitialized rank of a completed single-player game") {
            mapper.createRankingOfPlayers(
                isTrialOver = true,
                rankingValues = listOf(0.0),
                countOfPlayers = 1,
            ) shouldBe listOf(RankOfPlayer(1L, 1.0))
        }

        test("preserves Ludii ranks for completed multiplayer games") {
            mapper.createRankingOfPlayers(
                isTrialOver = true,
                rankingValues = listOf(1.0, 1.5, 1.5),
                countOfPlayers = 3,
            ) shouldBe listOf(RankOfPlayer(1L, 1.0), RankOfPlayer(2L, 1.5), RankOfPlayer(3L, 1.5))
        }

        test("maps Participant timings in participant order and converts nanoseconds to milliseconds") {
            val secondParticipant =
                MetricsOfParticipantInTrial().apply {
                    decisionsOfParticipant.add(DecisionOfParticipant(1L, 1L, 2L, 2L))
                    decisionsOfParticipant.add(DecisionOfParticipant(2L, 2L, 1L, 2L))
                    decisionsOfParticipant.add(DecisionOfParticipant(4L, 4L, 2L, 2L))
                    totalThinkingTimeInNanoseconds.set(4_999_999L)
                }
            val firstParticipant =
                MetricsOfParticipantInTrial().apply {
                    decisionsOfParticipant.add(DecisionOfParticipant(0L, 0L, 1L, 1L))
                    decisionsOfParticipant.add(DecisionOfParticipant(3L, 3L, 2L, 1L))
                    totalThinkingTimeInNanoseconds.set(8_000_000L)
                }

            mapper.createTimingsOfParticipants(
                mapOf(2 to secondParticipant, 1 to firstParticipant),
            ) shouldBe
                listOf(
                    TimingOfParticipant(1L, 2L, 8L),
                    TimingOfParticipant(2L, 3L, 4L),
                )
        }

        test("maps per-player turn counts in player order") {
            mapper.createTurnCountsOfPlayers(mapOf(3 to 8, 1 to 5, 2 to 6)) shouldBe
                listOf(
                    TurnsOfPlayer(1L, 5L),
                    TurnsOfPlayer(2L, 6L),
                    TurnsOfPlayer(3L, 8L),
                )
        }
    })
