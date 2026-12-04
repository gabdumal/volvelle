import { useCallback, useMemo } from "react";

import type {
  DtoOfCatalogueOfVariants,
  DtoOfVariant,
} from "@/shared/api/generated/variants/commands";

import {
  countActivationStates,
  createActivationUpdates,
} from "@/features/variants/model/utilities-of-variant";
import {
  type ActivationByIdOfVariant,
  useStateOfVariantWorkspace,
} from "@/features/variants/state/state-of-variant-workspace";

interface PropsOfUseVariantActivationDraft {
  variants: readonly DtoOfVariant[];
}

interface StateOfVariantActivationDraft {
  applySavedCatalogue: (catalogue: DtoOfCatalogueOfVariants) => void;
  countsOfActivation: ReturnType<typeof countActivationStates>;
  discardChanges: () => void;
  setActivationOfVariant: (idOfVariant: string, isActive: boolean) => void;
  setActivationOfVariants: (variants: readonly DtoOfVariant[], isActive: boolean) => void;
  updatesOfActivation: ReturnType<typeof createActivationUpdates>;
  variantsWithActivation: readonly DtoOfVariant[];
}

const createActivationStateOfVariants = (
  variants: readonly DtoOfVariant[],
): ActivationByIdOfVariant =>
  Object.fromEntries(variants.map((variant) => [variant.id, variant.isActive]));

const useVariantActivationDraft = ({
  variants,
}: PropsOfUseVariantActivationDraft): StateOfVariantActivationDraft => {
  const {
    activationByIdOfVariant: activationByIdOfStagedVariants,
    setActivationByIdOfVariant,
    setViewOfVariantWorkspace,
  } = useStateOfVariantWorkspace();
  const activationByIdOfInitialVariants = useMemo(
    () => createActivationStateOfVariants(variants),
    [variants],
  );
  const activationByIdOfVariant = activationByIdOfStagedVariants ?? activationByIdOfInitialVariants;
  const variantsWithActivation = useMemo(
    () =>
      variants.map((variant) => ({
        ...variant,
        isActive: activationByIdOfVariant[variant.id] ?? variant.isActive,
      })),
    [activationByIdOfVariant, variants],
  );
  const countsOfActivation = useMemo(
    () => countActivationStates(variants, activationByIdOfVariant),
    [activationByIdOfVariant, variants],
  );
  const updatesOfActivation = useMemo(
    () => createActivationUpdates(variants, activationByIdOfVariant),
    [activationByIdOfVariant, variants],
  );

  const setActivationOfVariant = useCallback(
    (idOfVariant: string, isActive: boolean): void => {
      setActivationByIdOfVariant((current) => ({
        ...(current ?? activationByIdOfInitialVariants),
        [idOfVariant]: isActive,
      }));
    },
    [activationByIdOfInitialVariants, setActivationByIdOfVariant],
  );

  const setActivationOfVariants = useCallback(
    (variantsToUpdate: readonly DtoOfVariant[], isActive: boolean): void => {
      setActivationByIdOfVariant((current) => {
        const next = { ...(current ?? activationByIdOfInitialVariants) };
        for (const variant of variantsToUpdate) {
          next[variant.id] = isActive;
        }
        return next;
      });
    },
    [activationByIdOfInitialVariants, setActivationByIdOfVariant],
  );

  const discardChanges = useCallback((): void => {
    setActivationByIdOfVariant(null);
    setViewOfVariantWorkspace("included");
  }, [setActivationByIdOfVariant, setViewOfVariantWorkspace]);

  const applySavedCatalogue = useCallback(
    (catalogue: DtoOfCatalogueOfVariants): void => {
      setActivationByIdOfVariant(createActivationStateOfVariants(catalogue.variants));
      setViewOfVariantWorkspace("included");
    },
    [setActivationByIdOfVariant, setViewOfVariantWorkspace],
  );

  return {
    applySavedCatalogue,
    countsOfActivation,
    discardChanges,
    setActivationOfVariant,
    setActivationOfVariants,
    updatesOfActivation,
    variantsWithActivation,
  };
};

export { useVariantActivationDraft };
export type { StateOfVariantActivationDraft };
