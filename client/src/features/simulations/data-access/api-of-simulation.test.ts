import { describe, expect, it } from "vite-plus/test";

import {
  ErrorFromSimulationApi,
  isAgentDiscoveryErrorOfSimulation,
  isLoadErrorOfSimulation,
  isNotFoundErrorOfSimulation,
} from "@/features/simulations/data-access/api-of-simulation";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandTransport,
} from "@/shared/api/api-for-commands";
import { ERROR_CODES_OF_SIMULATION } from "@/shared/api/generated/simulations/errors";
import { ErrorForInvalidApiResponse } from "@/shared/api/validation-of-api-response";

const createErrorFromSimulationApi = (code: string): ErrorFromSimulationApi =>
  new ErrorFromSimulationApi({ code, message: "Simulation request failed." });

describe("Simulation API error classification", () => {
  it("recognizes agent discovery failures that the UI can explain", () => {
    expect(
      isAgentDiscoveryErrorOfSimulation(
        createErrorFromSimulationApi(ERROR_CODES_OF_SIMULATION.ludiiRuntimeUnavailable),
      ),
    ).toBe(true);
    expect(
      isAgentDiscoveryErrorOfSimulation(
        createErrorFromSimulationApi(ERROR_CODES_OF_SIMULATION.invalidIdOfVariant),
      ),
    ).toBe(true);
  });

  it("does not classify unrelated simulation errors as agent discovery failures", () => {
    expect(
      isAgentDiscoveryErrorOfSimulation(
        createErrorFromSimulationApi(ERROR_CODES_OF_SIMULATION.simulationStorageError),
      ),
    ).toBe(false);
    expect(isAgentDiscoveryErrorOfSimulation(new TypeError("Unexpected failure"))).toBe(false);
  });

  it("recognizes an invalid simulation identifier as a not-found error", () => {
    expect(
      isNotFoundErrorOfSimulation(
        createErrorFromSimulationApi(ERROR_CODES_OF_SIMULATION.invalidIdOfSimulation),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfSimulation(
        createErrorFromSimulationApi(ERROR_CODES_OF_SIMULATION.simulationNotFound),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfSimulation(
        createErrorFromSimulationApi(ERROR_CODES_OF_SIMULATION.simulationStorageError),
      ),
    ).toBe(false);
    expect(isNotFoundErrorOfSimulation(new TypeError("Unexpected failure"))).toBe(false);
    expect(isNotFoundErrorOfSimulation(null)).toBe(false);
  });

  it("recognizes transport, command, and response-validation failures", () => {
    expect(
      isLoadErrorOfSimulation(
        createErrorFromSimulationApi(ERROR_CODES_OF_SIMULATION.ludiiRuntimeUnavailable),
      ),
    ).toBe(true);
    expect(
      isLoadErrorOfSimulation(new ErrorFromCommandTransport("load Ludii agents", new Error())),
    ).toBe(true);
    expect(isLoadErrorOfSimulation(new ErrorForInvalidApiResponse("Ludii agents"))).toBe(true);
    expect(isLoadErrorOfSimulation(new ErrorForInvalidCommandResponse())).toBe(true);
  });

  it("does not disguise unexpected programming errors as loading failures", () => {
    expect(isLoadErrorOfSimulation(new TypeError("Cannot read properties of undefined"))).toBe(
      false,
    );
  });
});
