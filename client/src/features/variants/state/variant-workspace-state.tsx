import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  createContext,
  useContext,
  useMemo,
  useState,
} from "react";

type ActivationByVariantId = Partial<Record<string, boolean>>;
type VariantWorkspaceView = "included" | "manage";

interface StateOfVariantWorkspace {
  activationById: ActivationByVariantId | null;
  selectedView: VariantWorkspaceView;
  setActivationById: Dispatch<SetStateAction<ActivationByVariantId | null>>;
  setSelectedView: Dispatch<SetStateAction<VariantWorkspaceView>>;
}

interface PropsOfVariantWorkspaceStateProvider {
  children: ReactNode;
}

const ContextOfVariantWorkspaceState = createContext<StateOfVariantWorkspace | null>(null);

const VariantWorkspaceStateProvider = ({ children }: PropsOfVariantWorkspaceStateProvider) => {
  const [activationById, setActivationById] = useState<ActivationByVariantId | null>(null);
  const [selectedView, setSelectedView] = useState<VariantWorkspaceView>("included");
  const value = useMemo(
    () => ({ activationById, selectedView, setActivationById, setSelectedView }),
    [activationById, selectedView],
  );

  return (
    <ContextOfVariantWorkspaceState.Provider value={value}>
      {children}
    </ContextOfVariantWorkspaceState.Provider>
  );
};

const useVariantWorkspaceState = (): StateOfVariantWorkspace => {
  const state = useContext(ContextOfVariantWorkspaceState);
  if (state === null) {
    throw new Error("useVariantWorkspaceState must be used within VariantWorkspaceStateProvider.");
  }
  return state;
};

export { VariantWorkspaceStateProvider, useVariantWorkspaceState };
export type { ActivationByVariantId, VariantWorkspaceView };
