import type { MutationFunction } from "@tanstack/react-query";

import type { IdOfDevelopmentMutation } from "@/shared/development/registry-of-development-mutations";

/**
 * Adds scenario overrides only in development builds. The implementation containing the
 * scenario registry is dynamically imported behind Vite's compile-time DEV flag, so it is
 * absent from production bundles.
 */
const mutationFunctionWithDevelopmentState =
  <TData, TVariables>(
    idOfMutation: IdOfDevelopmentMutation,
    executeMutation: MutationFunction<TData, TVariables>,
  ): MutationFunction<TData, TVariables> =>
  async (variables, context) => {
    if (!import.meta.env.DEV) {
      return await executeMutation(variables, context);
    }

    const { executeMutationWithDevelopmentState } =
      await import("@/shared/mutation/development/mutation-function-with-development-state.dev");

    return await executeMutationWithDevelopmentState({
      context,
      executeMutation,
      idOfMutation,
      variables,
    });
  };

export { mutationFunctionWithDevelopmentState };
