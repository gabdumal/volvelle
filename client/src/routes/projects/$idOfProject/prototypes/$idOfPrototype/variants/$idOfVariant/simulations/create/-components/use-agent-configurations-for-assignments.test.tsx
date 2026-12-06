import type { PropsWithChildren } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { PLAYER_NUMBER_OFFSET } from "@/features/simulations/model/constants-of-simulation";
import { useAgentConfigurationsForAssignments } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create/-components/use-agent-configurations-for-assignments";
import { AT_LEAST_ONE } from "@/shared/lib/utils";

const ID_OF_VARIANT = "variant-1";
const NUMBER_OF_FIRST_PLAYER = PLAYER_NUMBER_OFFSET;
const NUMBER_OF_SECOND_PLAYER = NUMBER_OF_FIRST_PLAYER + AT_LEAST_ONE;

type AgentConfiguration = Awaited<
  ReturnType<typeof apiOfSimulation.inspectLudiiAgentsForVariant>
>[number];

const createAgent = (registeredName: string): AgentConfiguration => ({
  className: null,
  defaultLeniency: null,
  defaultMaxIterationsPerMove: null,
  defaultMaxSearchDepthPerMove: null,
  defaultMaxSecondsPerMove: null,
  error: null,
  friendlyName: null,
  registeredName,
  seedability: "GUARANTEED",
  seedabilityDetails: "",
});

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

afterEach(() => {
  vi.restoreAllMocks();
  queryClient.clear();
});

describe("useAgentConfigurationsForAssignments", () => {
  it("does not inspect agents until at least one player has selected an agent", () => {
    const inspectAgents = vi.spyOn(apiOfSimulation, "inspectLudiiAgentsForVariant");
    const { result } = renderHook(() => useAgentConfigurationsForAssignments(ID_OF_VARIANT), {
      wrapper,
    });

    expect(result.current.agentConfigurations).toEqual([]);
    expect(result.current.registeredNamesOfAgentsBeingInspected).toEqual([]);
    expect(inspectAgents).not.toHaveBeenCalled();
  });

  it("keeps cached agent configurations available after an inspection refresh fails", async () => {
    const registeredNames = ["Agent A"];
    const error = new Error("Agent inspection failed.");
    const keyOfAgentConfigurations = keysOfSimulation.configurationsOfAgentsForVariant(
      ID_OF_VARIANT,
      registeredNames,
    );
    queryClient.setQueryData(keyOfAgentConfigurations, [createAgent("Agent A")]);
    await queryClient.invalidateQueries({
      exact: true,
      queryKey: keyOfAgentConfigurations,
      refetchType: "none",
    });
    vi.spyOn(apiOfSimulation, "inspectLudiiAgentsForVariant").mockRejectedValue(error);
    const { result } = renderHook(() => useAgentConfigurationsForAssignments(ID_OF_VARIANT), {
      wrapper,
    });

    act(() => {
      result.current.handleAgentSelected(NUMBER_OF_FIRST_PLAYER, "Agent A");
    });

    await waitFor(() => {
      expect(result.current.refreshErrorOfAgentConfigurations).toBe(error);
    });

    expect(result.current.errorOfAgentConfigurations).toBeNull();
    expect(result.current.agentConfigurations).toEqual([createAgent("Agent A")]);
  });

  it("reports an initial inspection failure when no cached configuration exists", async () => {
    const error = new Error("Agent inspection failed.");
    vi.spyOn(apiOfSimulation, "inspectLudiiAgentsForVariant").mockRejectedValue(error);
    const { result } = renderHook(() => useAgentConfigurationsForAssignments(ID_OF_VARIANT), {
      wrapper,
    });

    act(() => {
      result.current.handleAgentSelected(NUMBER_OF_FIRST_PLAYER, "Agent A");
    });

    await waitFor(() => {
      expect(result.current.errorOfAgentConfigurations).toBe(error);
    });

    expect(result.current.refreshErrorOfAgentConfigurations).toBeNull();
    expect(result.current.agentConfigurations).toEqual([]);
  });

  it("keeps each player's selection distinct while inspecting duplicate agents only once", async () => {
    const inspectAgents = vi
      .spyOn(apiOfSimulation, "inspectLudiiAgentsForVariant")
      .mockResolvedValue([createAgent("Agent A"), createAgent("Agent B"), createAgent("Agent C")]);
    const { result } = renderHook(() => useAgentConfigurationsForAssignments(ID_OF_VARIANT), {
      wrapper,
    });

    act(() => {
      result.current.handleAgentSelected(NUMBER_OF_FIRST_PLAYER, "Agent A");
      result.current.handleAgentSelected(NUMBER_OF_SECOND_PLAYER, "Agent B");
    });

    await waitFor(() => {
      expect(inspectAgents).toHaveBeenLastCalledWith(ID_OF_VARIANT, ["Agent A", "Agent B"]);
    });

    act(() => {
      result.current.handleAgentSelected(NUMBER_OF_FIRST_PLAYER, "Agent B");
    });

    await waitFor(() => {
      expect(inspectAgents).toHaveBeenLastCalledWith(ID_OF_VARIANT, ["Agent B"]);
    });

    act(() => {
      result.current.handleAgentSelected(NUMBER_OF_SECOND_PLAYER, "Agent C");
    });

    await waitFor(() => {
      expect(inspectAgents).toHaveBeenLastCalledWith(ID_OF_VARIANT, ["Agent B", "Agent C"]);
    });
  });
});
