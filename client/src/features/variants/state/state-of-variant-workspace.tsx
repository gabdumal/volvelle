import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  createContext,
  useContext,
  useMemo,
  useState,
} from "react";

type ActivationByIdOfVariant = Partial<Record<string, boolean>>;
type ViewOfVariantWorkspace = "included" | "manage";

interface StateOfVariantWorkspace {
  activationByIdOfVariant: ActivationByIdOfVariant | null;
  setActivationByIdOfVariant: Dispatch<SetStateAction<ActivationByIdOfVariant | null>>;
  setViewOfVariantWorkspace: Dispatch<SetStateAction<ViewOfVariantWorkspace>>;
  viewOfVariantWorkspace: ViewOfVariantWorkspace;
}

interface PropsOfProviderOfVariantWorkspaceState {
  children: ReactNode;
}

const ContextOfVariantWorkspaceState = createContext<StateOfVariantWorkspace | null>(null);

const ProviderOfVariantWorkspaceState = ({ children }: PropsOfProviderOfVariantWorkspaceState) => {
  const [activationByIdOfVariant, setActivationByIdOfVariant] =
    useState<ActivationByIdOfVariant | null>(null);
  const [viewOfVariantWorkspace, setViewOfVariantWorkspace] =
    useState<ViewOfVariantWorkspace>("included");
  const value = useMemo(
    () => ({
      activationByIdOfVariant,
      setActivationByIdOfVariant,
      setViewOfVariantWorkspace,
      viewOfVariantWorkspace,
    }),
    [activationByIdOfVariant, viewOfVariantWorkspace],
  );

  return (
    <ContextOfVariantWorkspaceState.Provider value={value}>
      {children}
    </ContextOfVariantWorkspaceState.Provider>
  );
};

const useStateOfVariantWorkspace = (): StateOfVariantWorkspace => {
  const state = useContext(ContextOfVariantWorkspaceState);
  if (state === null) {
    throw new Error(
      "useStateOfVariantWorkspace must be used within ProviderOfVariantWorkspaceState.",
    );
  }
  return state;
};

export { ProviderOfVariantWorkspaceState, useStateOfVariantWorkspace };
export type { ActivationByIdOfVariant, ViewOfVariantWorkspace };
