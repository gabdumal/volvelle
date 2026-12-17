package com.gabdumal.volvelle.service.simulations

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

/** Same-JVM overlap and mutable-state isolation acceptance for every catalogue workload. */
class IntegrationTestOfLudiiWorkloadConcurrency :
    FunSpec({
        test("certifies generic 4/8/12/16-way real-Trial overlap for every catalogue workload") {
            ProfilesOfLudiiWorkloads.all.forEachIndexed { profileIndex, profile ->
                profile.maximumConcurrentTrials shouldBe 8
                profile.certificationMaximumConcurrentTrials shouldBe 16
                CERTIFICATION_TRIAL_SLOT_COUNTS.forEach { capacity ->
                    verifyIndependentRealWorkloadTrialsAtCapacity(profile, profileIndex, capacity)
                }
            }
        }
    })
