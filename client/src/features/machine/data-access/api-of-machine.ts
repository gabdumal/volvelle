import {
  ErrorFromCommandApi,
  createCommandExecutor,
  executeRawCommand,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfMachineSettings,
  type PreferenceOfTrialSlots,
  type ResponseOfMachineSettings_Serialize as ResponseOfMachineSettings,
  commands,
} from "@/shared/api/generated/machine/commands";

class ErrorFromMachineApi extends ErrorFromCommandApi<CommandErrorOfMachineSettings> {
  public constructor(error: CommandErrorOfMachineSettings) {
    super(error, "ErrorFromMachineApi");
  }
}

const executeMachineCommand = createCommandExecutor<CommandErrorOfMachineSettings>(
  "machine",
  (error) => new ErrorFromMachineApi(error),
);

const apiOfMachine = {
  getSettings: async (): Promise<ResponseOfMachineSettings> =>
    await executeRawCommand({
      command: commands.getMachineSettings,
      commandIdentifier: "get_machine_settings",
      commandName: "load machine settings",
      feature: "machine",
      nameOfResource: "machine settings",
    }),
  updateTrialSlotPreference: async (
    preference: PreferenceOfTrialSlots,
  ): Promise<ResponseOfMachineSettings> =>
    await executeMachineCommand({
      command: async () => await commands.updateTrialSlotPreference({ preference }),
      commandIdentifier: "update_trial_slot_preference",
      commandName: "save trial-slot preference",
      nameOfResource: "machine settings",
    }),
};

export { apiOfMachine, ErrorFromMachineApi };
