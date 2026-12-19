import {
  ErrorFromCommandApi,
  createCommandExecutor,
  executeRawCommand,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfMachineSettings,
  type PreferenceOfTrialSlots,
  type ResponseOfBackupCreation,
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
  createBackup: async (pathOfParentDirectory: string): Promise<ResponseOfBackupCreation> =>
    await executeMachineCommand({
      command: async () => await commands.createBackup(pathOfParentDirectory),
      commandIdentifier: "create_backup",
      commandName: "create backup",
      nameOfResource: "backup",
    }),
  getSettings: async (): Promise<ResponseOfMachineSettings> =>
    await executeRawCommand({
      command: commands.getMachineSettings,
      commandIdentifier: "get_machine_settings",
      commandName: "load machine settings",
      feature: "machine",
      nameOfResource: "machine settings",
    }),
  restoreBackup: async (pathOfBackupDirectory: string): Promise<void> => {
    await executeMachineCommand({
      command: async () => await commands.restoreBackup(pathOfBackupDirectory),
      commandIdentifier: "restore_backup",
      commandName: "restore backup",
      nameOfResource: "backup",
    });
  },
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
