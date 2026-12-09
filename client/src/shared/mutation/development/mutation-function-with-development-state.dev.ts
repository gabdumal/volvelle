import type { MutationFunction } from "@tanstack/react-query";

import type { IdOfDevelopmentMutation } from "@/shared/development/registry-of-development-mutations";

import { getRuntimeOfDevelopmentOverrides } from "@/shared/development/runtime-of-development-overrides";

interface PropsOfExecuteMutationWithDevelopmentState<TData, TVariables> {
  context: Parameters<MutationFunction<TData, TVariables>>[1];
  executeMutation: MutationFunction<TData, TVariables>;
  idOfMutation: IdOfDevelopmentMutation;
  variables: TVariables;
}

const executeMutationWithDevelopmentState = async <TData, TVariables>({
  context,
  executeMutation,
  idOfMutation,
  variables,
}: PropsOfExecuteMutationWithDevelopmentState<TData, TVariables>): Promise<TData> => {
  const override = getRuntimeOfDevelopmentOverrides().getOverrideOfMutation(idOfMutation);

  if (override === null) {
    return await executeMutation(variables, context);
  }

  if (typeof override.delayMs === "number") {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, override.delayMs);
    });
  }

  throw new Error(override.error.message);
};

export { executeMutationWithDevelopmentState };
