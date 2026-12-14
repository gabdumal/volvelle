package com.gabdumal.volvelle.service.runtime

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Fair admission control shared by every Ludii operation in the runtime JVM.
 *
 * Trial work may hold up to [maximumCountOfTrialSlots] shared leases. Inspection, compilation,
 * and agent-registry operations hold an exclusive lease. Waiters are admitted in FIFO order;
 * once an exclusive waiter reaches the head of the queue, later Trials cannot bypass it.
 */
class AdmissionOfLudiiRuntime(
    val maximumCountOfTrialSlots: Int,
) {
    private val mutex = Mutex()
    private val waiters = ArrayDeque<Waiter>()
    private var countOfActiveTrials = 0
    private var hasActiveExclusiveOperation = false
    private var isAccepting = true

    init {
        require(maximumCountOfTrialSlots > 0) {
            "The Ludii runtime must allow at least one Trial slot."
        }
    }

    suspend fun <T> withTrialLease(operation: suspend () -> T): T = withLease(KindOfRuntimeLease.TRIAL, operation)

    suspend fun <T> withExclusiveLease(operation: suspend () -> T): T =
        withLease(KindOfRuntimeLease.EXCLUSIVE, operation)

    /** Stops new admissions and fails operations that have not yet acquired a lease. */
    suspend fun closeAdmission() {
        mutex.withLock {
            isAccepting = false
            val failure = IllegalStateException("The Ludii runtime is shutting down.")
            waiters.forEach { waiter -> waiter.ready.completeExceptionally(failure) }
            waiters.clear()
        }
    }

    internal suspend fun snapshot(): SnapshotOfLudiiRuntimeAdmission =
        mutex.withLock {
            SnapshotOfLudiiRuntimeAdmission(
                countOfActiveTrials = countOfActiveTrials,
                hasActiveExclusiveOperation = hasActiveExclusiveOperation,
                countOfWaitingOperations = waiters.size,
                isAccepting = isAccepting,
            )
        }

    private suspend fun <T> withLease(
        kind: KindOfRuntimeLease,
        operation: suspend () -> T,
    ): T {
        acquire(kind)
        try {
            return operation()
        } finally {
            release(kind)
        }
    }

    private suspend fun acquire(kind: KindOfRuntimeLease) {
        val waiter = Waiter(kind)
        mutex.withLock {
            check(isAccepting) { "The Ludii runtime is shutting down." }
            waiters.addLast(waiter)
            grantAvailableLeases()
        }

        try {
            waiter.ready.await()
        } catch (failure: CancellationException) {
            mutex.withLock {
                if (waiters.remove(waiter)) {
                    grantAvailableLeases()
                } else if (waiter.wasGranted) {
                    releaseLocked(kind)
                    waiter.wasGranted = false
                    grantAvailableLeases()
                }
            }
            throw failure
        }
    }

    private suspend fun release(kind: KindOfRuntimeLease) {
        mutex.withLock {
            releaseLocked(kind)
            grantAvailableLeases()
        }
    }

    /** Must be called while [mutex] is held. */
    private fun releaseLocked(kind: KindOfRuntimeLease) {
        when (kind) {
            KindOfRuntimeLease.TRIAL -> {
                check(countOfActiveTrials > 0) { "A Ludii Trial lease was released more than once." }
                countOfActiveTrials -= 1
            }
            KindOfRuntimeLease.EXCLUSIVE -> {
                check(hasActiveExclusiveOperation) { "No exclusive Ludii runtime lease is active." }
                hasActiveExclusiveOperation = false
            }
        }
    }

    /** Must be called while [mutex] is held. */
    private fun grantAvailableLeases() {
        if (hasActiveExclusiveOperation) {
            return
        }

        val firstWaiter = waiters.firstOrNull() ?: return
        if (firstWaiter.kind == KindOfRuntimeLease.EXCLUSIVE) {
            if (countOfActiveTrials == 0) {
                waiters.removeFirst()
                firstWaiter.wasGranted = true
                hasActiveExclusiveOperation = true
                firstWaiter.ready.complete(Unit)
            }
            return
        }

        while (
            countOfActiveTrials < maximumCountOfTrialSlots &&
            waiters.firstOrNull()?.kind == KindOfRuntimeLease.TRIAL
        ) {
            val waiter = waiters.removeFirst()
            waiter.wasGranted = true
            countOfActiveTrials += 1
            waiter.ready.complete(Unit)
        }
    }

    private class Waiter(
        val kind: KindOfRuntimeLease,
    ) {
        val ready = CompletableDeferred<Unit>()
        var wasGranted = false
    }

    private enum class KindOfRuntimeLease {
        TRIAL,
        EXCLUSIVE,
    }
}

internal data class SnapshotOfLudiiRuntimeAdmission(
    val countOfActiveTrials: Int,
    val hasActiveExclusiveOperation: Boolean,
    val countOfWaitingOperations: Int,
    val isAccepting: Boolean,
)
