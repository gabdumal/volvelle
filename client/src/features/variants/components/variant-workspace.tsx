import { useState } from "react";

import type { DtoOfVariant, DtoOfVariantCatalogue } from "@/shared/api/generated/variants/commands";

import { ActiveVariantsTable } from "@/features/variants/components/active-variants-table";
import { ManageVariantsPanel } from "@/features/variants/components/manage-variants-panel";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

interface PropsOfVariantWorkspace {
  catalogue: DtoOfVariantCatalogue;
  idOfPrototype: string;
  onRetry: () => void;
  onSelectVariant: (variant: DtoOfVariant) => void;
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
  onSelectVariant,
  refreshError,
}: PropsOfVariantWorkspace) => {
  const [activationById, setActivationById] = useState<Partial<Record<string, boolean>>>(() =>
    createActivationStateOfVariants(catalogue.variants),
  );
  const [selectedView, setSelectedView] = useState("included");

  const handleViewChange = (value: string): void => {
    if (value === "included" || value === "manage") {
      setSelectedView(value);
    }
  };

  const handleCancelManagement = (): void => {
    setActivationById(createActivationStateOfVariants(catalogue.variants));
    setSelectedView("included");
  };

  const handleActivationSaved = (savedCatalogue: DtoOfVariantCatalogue): void => {
    setActivationById(createActivationStateOfVariants(savedCatalogue.variants));
    setSelectedView("included");
  };

  return (
    <div className="grid min-w-0 gap-4">
      {refreshError === null ? null : (
        <Alert className="grid-cols-[1fr_auto] items-center" variant="destructive">
          <AlertTitle>Could not refresh the variant catalogue</AlertTitle>
          <AlertDescription>Showing the last available catalogue.</AlertDescription>
          <AlertAction className="static row-span-2 self-center">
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
            onSelectVariant={onSelectVariant}
            totalCount={catalogue.variants.length}
            variants={catalogue.variants.filter((variant) => variant.isActive)}
          />
        </TabsContent>
        <TabsContent className="w-full min-w-0 pt-3" value="manage">
          <ManageVariantsPanel
            activationById={activationById}
            idOfPrototype={idOfPrototype}
            onActivationByIdChange={setActivationById}
            onCancel={handleCancelManagement}
            onSelectVariant={onSelectVariant}
            onSuccess={handleActivationSaved}
            variants={catalogue.variants}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export { VariantWorkspace };
