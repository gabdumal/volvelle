import { type Dispatch, type SetStateAction, useMemo } from "react";

import type {
  DtoOfCatalogueOfVariants,
  DtoOfVariant,
} from "@/shared/api/generated/variants/commands";

import { PanelForVariantManagement } from "@/features/variants/components/panel-for-variant-management";
import { TableOfActiveVariants } from "@/features/variants/components/table-of-active-variants";
import {
  type ActivationByIdOfVariant,
  useStateOfVariantWorkspace,
} from "@/features/variants/state/state-of-variant-workspace";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

interface PropsOfWorkspaceOfVariants {
  catalogue: DtoOfCatalogueOfVariants;
  idOfProject: string;
  idOfPrototype: string;
  onRetry: () => void;
  refreshError: Error | null;
}

const createActivationStateOfVariants = (
  variants: readonly DtoOfVariant[],
): Partial<Record<string, boolean>> =>
  Object.fromEntries(variants.map((variant) => [variant.id, variant.isActive]));

const WorkspaceOfVariants = ({
  catalogue,
  idOfProject,
  idOfPrototype,
  onRetry,
  refreshError,
}: PropsOfWorkspaceOfVariants) => {
  const {
    activationByIdOfVariant: activationByIdOfStagedVariants,
    setActivationByIdOfVariant: setActivationByIdOfStagedVariants,
    setViewOfVariantWorkspace,
    viewOfVariantWorkspace,
  } = useStateOfVariantWorkspace();
  const activationByIdOfInitialVariants = useMemo(
    () => createActivationStateOfVariants(catalogue.variants),
    [catalogue.variants],
  );
  const activationByIdOfVariant = activationByIdOfStagedVariants ?? activationByIdOfInitialVariants;

  const handleActivationByIdChange: Dispatch<SetStateAction<ActivationByIdOfVariant>> = (
    action,
  ) => {
    setActivationByIdOfStagedVariants((current) => {
      const previous = current ?? activationByIdOfInitialVariants;
      return typeof action === "function" ? action(previous) : action;
    });
  };

  const handleViewChange = (value: string): void => {
    if (value === "included" || value === "manage") {
      setViewOfVariantWorkspace(value);
    }
  };

  const handleCancelManagement = (): void => {
    setActivationByIdOfStagedVariants(null);
    setViewOfVariantWorkspace("included");
  };

  const handleActivationSaved = (savedCatalogue: DtoOfCatalogueOfVariants): void => {
    setActivationByIdOfStagedVariants(createActivationStateOfVariants(savedCatalogue.variants));
    setViewOfVariantWorkspace("included");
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
      <Tabs
        className="w-full min-w-0"
        onValueChange={handleViewChange}
        value={viewOfVariantWorkspace}
      >
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="included">Included</TabsTrigger>
          <TabsTrigger value="manage">Manage variants</TabsTrigger>
        </TabsList>
        <TabsContent className="w-full min-w-0 pt-3" value="included">
          <TableOfActiveVariants
            countOfTotalVariants={catalogue.variants.length}
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
            variants={catalogue.variants.filter((variant) => variant.isActive)}
          />
        </TabsContent>
        <TabsContent className="w-full min-w-0 pt-3" value="manage">
          <PanelForVariantManagement
            activationByIdOfVariant={activationByIdOfVariant}
            idOfProject={idOfProject}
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

export { WorkspaceOfVariants };
