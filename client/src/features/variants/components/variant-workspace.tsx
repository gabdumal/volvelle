import { useState } from "react";

import type { DtoOfVariant, DtoOfVariantCatalogue } from "@/shared/api/generated/variants/commands";

import { ActiveVariantsTable } from "@/features/variants/components/active-variants-table";
import { ManageVariantsPanel } from "@/features/variants/components/manage-variants-panel";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

interface PropsOfVariantWorkspace {
  catalogue: DtoOfVariantCatalogue;
  idOfPrototype: string;
  onRetry: () => void;
  onSelectVariant: (variant: DtoOfVariant) => void;
  refreshError: Error | null;
}

const CLASS_NAME_OF_CATALOGUE_REFRESH_ERROR =
  "flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-3 py-2";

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

  const handleOpenManagement = (): void => {
    setSelectedView("manage");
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
        <div className={CLASS_NAME_OF_CATALOGUE_REFRESH_ERROR}>
          <p className="text-sm text-destructive">
            The variant catalogue could not be refreshed. Showing the last available catalogue.
          </p>
          <Button onClick={onRetry} size="sm" variant="outline">
            Try again
          </Button>
        </div>
      )}
      <Tabs onValueChange={handleViewChange} value={selectedView}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="included">Included</TabsTrigger>
          <TabsTrigger value="manage">Manage variants</TabsTrigger>
        </TabsList>
        <TabsContent className="pt-3" value="included">
          <ActiveVariantsTable
            onManage={handleOpenManagement}
            onSelectVariant={onSelectVariant}
            totalCount={catalogue.variants.length}
            variants={catalogue.variants.filter((variant) => variant.isActive)}
          />
        </TabsContent>
        <TabsContent className="pt-3" value="manage">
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
