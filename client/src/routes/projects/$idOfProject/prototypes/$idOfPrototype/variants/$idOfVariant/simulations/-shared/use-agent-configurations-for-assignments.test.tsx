import type { PropsWithChildren } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import {
  getUniqueRegisteredAgentNames,
  useAgentConfigurationsForAssignments,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/-shared/use-agent-configurations-for-assignments";

const ID_OF_VARIANT = "variant-77";
const COUNT_OF_AGENT_INSPECTION_REQUESTS = 2;

const createWrapper = (queryClient: QueryClient) => {
  const QueryClientTestWrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  QueryClientTestWrapper.displayName = "QueryClientTestWrapper";

  return QueryClientTestWrapper;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useAgentConfigurationsForAssignments", () => {
  it("does not inspect every compatible agent before a player selects one", () => {
    const queryClient = new QueryClient();
    const inspectAgents = vi.spyOn(apiOfSimulation, "inspectAgents").mockResolvedValue([]);

    const { unmount } = renderHook(() => useAgentConfigurationsForAssignments(ID_OF_VARIANT, []), {
      wrapper: createWrapper(queryClient),
    });

    expect(inspectAgents).not.toHaveBeenCalled();

    unmount();
    queryClient.clear();
  });

  it("inspects only the distinct selected agents when player assignments change", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const inspectAgents = vi.spyOn(apiOfSimulation, "inspectAgents").mockResolvedValue([]);

    const initialProps: { selectedNames: readonly string[] } = { selectedNames: [] };
    const { rerender, unmount } = renderHook(
      ({ selectedNames }: { selectedNames: readonly string[] }) =>
        useAgentConfigurationsForAssignments(ID_OF_VARIANT, selectedNames),
      {
        initialProps,
        wrapper: createWrapper(queryClient),
      },
    );

    expect(inspectAgents).not.toHaveBeenCalled();

    rerender({ selectedNames: ["UCT"] });
    await waitFor(() => {
      expect(inspectAgents).toHaveBeenLastCalledWith(ID_OF_VARIANT, ["UCT"]);
    });

    rerender({ selectedNames: ["UCT", "Random", "UCT"] });
    await waitFor(() => {
      expect(inspectAgents).toHaveBeenLastCalledWith(ID_OF_VARIANT, ["Random", "UCT"]);
    });

    expect(inspectAgents).toHaveBeenCalledTimes(COUNT_OF_AGENT_INSPECTION_REQUESTS);

    unmount();
    queryClient.clear();
  });
});

describe("getUniqueRegisteredAgentNames", () => {
  it("removes empty assignments, deduplicates names, and sorts the selection", () => {
    expect(getUniqueRegisteredAgentNames(["", "   ", "UCT", "Random", "UCT"])).toEqual([
      "Random",
      "UCT",
    ]);
  });
});
