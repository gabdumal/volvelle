import { SCHEMA_OF_MACHINE_SETTINGS } from "@/features/machine/data-access/schemas-of-machine-settings";
import { ErrorFromCommandApi, createValidatedCommandExecutor } from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfMachineSettings,
  type PreferenceOfSimulationWorkers,
  type ResponseOfMachineSettings_Serialize,
  commands,
} from "@/shared/api/generated/machine/commands";

class ErrorFromMachineApi extends ErrorFromCommandApi<CommandErrorOfMachineSettings> {
  public constructor(error: CommandErrorOfMachineSettings) {
    super(error, "ErrorFromMachineApi");
  }
}

const executeMachineCommand = createValidatedCommandExecutor<CommandErrorOfMachineSettings>(
  "machine",
  (error) => new ErrorFromMachineApi(error),
);

const apiOfMachine = {
  getSettings: async (): Promise<ResponseOfMachineSettings_Serialize> =>
    await executeMachineCommand<ResponseOfMachineSettings_Serialize>({
      command: async () => ({
        data: await commands.getMachineSettings(),
        status: "ok",
      }),
      commandIdentifier: "get_machine_settings",
      commandName: "load machine settings",
      nameOfResource: "machine settings",
      schema: SCHEMA_OF_MACHINE_SETTINGS,
    }),
  updateSimulationWorkerPreference: async (
    preference: PreferenceOfSimulationWorkers,
  ): Promise<ResponseOfMachineSettings_Serialize> =>
    await executeMachineCommand<ResponseOfMachineSettings_Serialize>({
      command: async () => await commands.updateSimulationWorkerPreference({ preference }),
      commandIdentifier: "update_simulation_worker_preference",
      commandName: "save simulation worker preference",
      nameOfResource: "machine settings",
      schema: SCHEMA_OF_MACHINE_SETTINGS,
    }),
};

export { apiOfMachine, ErrorFromMachineApi };
