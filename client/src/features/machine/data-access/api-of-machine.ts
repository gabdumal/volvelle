import {
  type MachineSettings,
  SCHEMA_OF_MACHINE_SETTINGS,
} from "@/features/machine/data-access/schemas-of-machine-settings";
import { ErrorFromCommandApi, createValidatedCommandExecutor } from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfMachineSettings,
  type PreferenceOfTrialSlots,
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
  getSettings: async (): Promise<MachineSettings> => {
    const response = await executeMachineCommand<ResponseOfMachineSettings_Serialize>({
      command: async () => ({
        data: await commands.getMachineSettings(),
        status: "ok",
      }),
      commandIdentifier: "get_machine_settings",
      commandName: "load machine settings",
      nameOfResource: "machine settings",
      schema: SCHEMA_OF_MACHINE_SETTINGS,
    });

    return SCHEMA_OF_MACHINE_SETTINGS.parse(response);
  },
  updateTrialSlotPreference: async (
    preference: PreferenceOfTrialSlots,
  ): Promise<MachineSettings> => {
    const response = await executeMachineCommand<ResponseOfMachineSettings_Serialize>({
      command: async () => await commands.updateTrialSlotPreference({ preference }),
      commandIdentifier: "update_trial_slot_preference",
      commandName: "save trial-slot preference",
      nameOfResource: "machine settings",
      schema: SCHEMA_OF_MACHINE_SETTINGS,
    });

    return SCHEMA_OF_MACHINE_SETTINGS.parse(response);
  },
};

export { apiOfMachine, ErrorFromMachineApi };
