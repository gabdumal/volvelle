package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.DecisionOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe

class TestOfLudiiTrialResultMapper :
    FunSpec({
        val mapper = MapperOfLudiiTrialResult()

        test("does not expose a ranking for an unfinished trial") {
            mapper
                .createRanking(trialIsOver = false, rankingValues = listOf(1.0, 2.0), countOfPlayers = 2)
                .shouldBeEmpty()
        }

        test("normalizes the uninitialized rank of a completed single-player game") {
            mapper.createRanking(trialIsOver = true, rankingValues = listOf(0.0), countOfPlayers = 1) shouldBe
                listOf(RankOfPlayer(1L, 1.0))
        }

        test("preserves Ludii ranks for completed multiplayer games") {
            mapper.createRanking(trialIsOver = true, rankingValues = listOf(1.0, 1.5, 1.5), countOfPlayers = 3) shouldBe
                listOf(RankOfPlayer(1L, 1.0), RankOfPlayer(2L, 1.5), RankOfPlayer(3L, 1.5))
        }

        test("maps agent timings in participant order and converts nanoseconds to milliseconds") {
            val secondAgent =
                MetricsOfAgent().apply {
                    decisions.add(DecisionOfAgent(1L, 1L, 2L, 2L))
                    decisions.add(DecisionOfAgent(2L, 2L, 1L, 2L))
                    decisions.add(DecisionOfAgent(4L, 4L, 2L, 2L))
                    totalNanos.set(4_999_999L)
                }
            val firstAgent =
                MetricsOfAgent().apply {
                    decisions.add(DecisionOfAgent(0L, 0L, 1L, 1L))
                    decisions.add(DecisionOfAgent(3L, 3L, 2L, 1L))
                    totalNanos.set(8_000_000L)
                }

            mapper.createTimings(mapOf(2 to secondAgent, 1 to firstAgent)) shouldBe
                listOf(
                    TimingOfAgent(1L, 2L, 8L),
                    TimingOfAgent(2L, 3L, 4L),
                )
        }

        test("maps per-player turn counts in player order") {
            mapper.createTurnCounts(mapOf(3 to 8, 1 to 5, 2 to 6)) shouldBe
                listOf(
                    TurnsOfPlayer(1L, 5L),
                    TurnsOfPlayer(2L, 6L),
                    TurnsOfPlayer(3L, 8L),
                )
        }
    })
