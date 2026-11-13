import type { QueryObserverResult } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";

const retryQueryWithErrorToast = <TData>(
  refetch: () => Promise<QueryObserverResult<TData>>,
  entityName: string,
): void => {
  const defaultErrorDescription = `An unexpected error occurred while loading the ${entityName}. Please try again.`;

  const showErrorToast = (error: unknown) => {
    toast.add({
      description:
        error instanceof Error ? error.message : defaultErrorDescription,
      title: `Unable to load ${entityName}`,
      type: "error",
    });
  };

  Promise.resolve()
    .then(refetch)
    .then((result) => {
      if (result.isError) {
        showErrorToast(result.error);
      }
    })
    .catch(showErrorToast);
};

export { retryQueryWithErrorToast };
