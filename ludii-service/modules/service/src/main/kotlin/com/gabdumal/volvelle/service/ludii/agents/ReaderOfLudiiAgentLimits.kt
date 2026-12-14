package com.gabdumal.volvelle.service.ludii.agents

import other.AI
import java.lang.reflect.InaccessibleObjectException

/**
 * Reads optional limit getters from Ludii's Java AI base type.
 * A missing or inaccessible getter means Ludii does not expose that optional default.
 */
internal fun AI.readIntLimitOrNull(methodName: String): Int? =
    try {
        val method = AI::class.java.getDeclaredMethod(methodName)
        if (method.trySetAccessible()) method.invoke(this) as? Int else null
    } catch (_: ReflectiveOperationException) {
        null
    } catch (_: SecurityException) {
        null
    } catch (_: InaccessibleObjectException) {
        null
    }
