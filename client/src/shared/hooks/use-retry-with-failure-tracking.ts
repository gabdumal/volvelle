import { useState, useTransition } from "react";

interface FailureOfRetry {
  error: unknown;
  sourceError: unknown;
}

interface PropsOfUseRetryWithFailureTracking {
  error: unknown;
  onRetry: () => void | Promise<void>;
}

const useRetryWithFailureTracking = ({ error, onRetry }: PropsOfUseRetryWithFailureTracking) => {
  const [isPending, startTransition] = useTransition();
  const [failureOfRetry, setFailureOfRetry] = useState<FailureOfRetry | null>(null);
  const failureIsCurrent = failureOfRetry !== null && Object.is(failureOfRetry.sourceError, error);

  const retry = (): void => {
    setFailureOfRetry(null);
    startTransition(async () => {
      try {
        await onRetry();
      } catch (retryError: unknown) {
        setFailureOfRetry({ error: retryError, sourceError: error });
      }
    });
  };

  return {
    error: failureIsCurrent ? failureOfRetry.error : error,
    hasFailed: failureIsCurrent,
    isPending,
    retry,
  };
};

export { useRetryWithFailureTracking };
export type { PropsOfUseRetryWithFailureTracking };
