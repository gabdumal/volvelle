import type { QueryObserverResult } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { formatErrorMessage } from "@/lib/format-error-message";

const retryQueryWithErrorToast = <TData>(
  refetch: () => Promise<QueryObserverResult<TData>>,
  entityName: string,
): void => {
  const defaultErrorDescription = `An unexpected error occurred while loading the ${entityName}. Please try again.`;

  const showErrorToast = (error: unknown) => {
    toast.add({
      description: formatErrorMessage(error, defaultErrorDescription),
      title: `Unable to load the ${entityName}`,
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
