import { type Dispatch, type SetStateAction, useMemo } from "react";

import type { DtoOfVariant, DtoOfVariantCatalogue } from "@/shared/api/generated/variants/commands";

import { ActiveVariantsTable } from "@/features/variants/components/active-variants-table";
import { ManageVariantsPanel } from "@/features/variants/components/manage-variants-panel";
import {
  type ActivationByVariantId,
  useVariantWorkspaceState,
} from "@/features/variants/state/variant-workspace-state";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

interface PropsOfVariantWorkspace {
  catalogue: DtoOfVariantCatalogue;
  idOfPrototype: string;
  onRetry: () => void;
  refreshError: Error | null;
}

const createActivationStateOfVariants = (
  variants: readonly DtoOfVariant[],
): Partial<Record<string, boolean>> =>
  Object.fromEntries(variants.map((variant) => [variant.id, variant.isActive]));

const VariantWorkspace = ({
  catalogue,
  idOfPrototype,
  onRetry,
  refreshError,
}: PropsOfVariantWorkspace) => {
  const {
    activationById: stagedActivationById,
    selectedView,
    setActivationById: setStagedActivationById,
    setSelectedView,
  } = useVariantWorkspaceState();
  const initialActivationById = useMemo(
    () => createActivationStateOfVariants(catalogue.variants),
    [catalogue.variants],
  );
  const activationById = stagedActivationById ?? initialActivationById;

  const handleActivationByIdChange: Dispatch<SetStateAction<ActivationByVariantId>> = (action) => {
    setStagedActivationById((current) => {
      const previous = current ?? initialActivationById;
      return typeof action === "function" ? action(previous) : action;
    });
  };

  const handleViewChange = (value: string): void => {
    if (value === "included" || value === "manage") {
      setSelectedView(value);
    }
  };

  const handleCancelManagement = (): void => {
    setStagedActivationById(null);
    setSelectedView("included");
  };

  const handleActivationSaved = (savedCatalogue: DtoOfVariantCatalogue): void => {
    setStagedActivationById(createActivationStateOfVariants(savedCatalogue.variants));
    setSelectedView("included");
  };

  return (
    <div className="grid min-w-0 gap-4">
      {refreshError === null ? null : (
        <Alert
          className="flex flex-wrap items-center justify-between gap-3 pr-4"
          variant="destructive"
        >
          <div className="min-w-0">
            <AlertTitle>Could not refresh the variant catalogue</AlertTitle>
            <AlertDescription>Showing the last available catalogue.</AlertDescription>
          </div>
          <AlertAction className="static shrink-0">
            <Button onClick={onRetry} size="sm" variant="outline">
              Try again
            </Button>
          </AlertAction>
        </Alert>
      )}
      <Tabs className="w-full min-w-0" onValueChange={handleViewChange} value={selectedView}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="included">Included</TabsTrigger>
          <TabsTrigger value="manage">Manage variants</TabsTrigger>
        </TabsList>
        <TabsContent className="w-full min-w-0 pt-3" value="included">
          <ActiveVariantsTable
            totalCount={catalogue.variants.length}
            variants={catalogue.variants.filter((variant) => variant.isActive)}
          />
        </TabsContent>
        <TabsContent className="w-full min-w-0 pt-3" value="manage">
          <ManageVariantsPanel
            activationById={activationById}
            idOfPrototype={idOfPrototype}
            onActivationByIdChange={handleActivationByIdChange}
            onCancel={handleCancelManagement}
            onSuccess={handleActivationSaved}
            variants={catalogue.variants}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export { VariantWorkspace };
