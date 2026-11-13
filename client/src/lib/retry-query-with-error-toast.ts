import type { QueryObserverResult } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";

const retryQueryWithErrorToast = async <TData>(
  refetch: () => Promise<QueryObserverResult<TData>>,
  itemName: string,
): Promise<void> => {
  const defaultErrorDescription = `An unexpected error occurred while loading the ${itemName}. Please try again.`;

  const showErrorToast = (error: unknown) => {
    toast.add({
      description:
        error instanceof Error ? error.message : defaultErrorDescription,
      title: `Unable to load ${itemName}`,
      type: "error",
    });
  };

  try {
    const result = await refetch();

    if (result.isError) {
      showErrorToast(result.error);
    }
  } catch (error: unknown) {
    showErrorToast(error);
  }
};

export { retryQueryWithErrorToast };
