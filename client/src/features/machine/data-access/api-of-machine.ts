import { z } from "zod";

import type { ResponseOfMachineSettings } from "@/shared/api/types-of-machine-settings";

import {
  type MachineSettings,
  SCHEMA_OF_BACKUP_CREATION,
  SCHEMA_OF_MACHINE_SETTINGS,
} from "@/features/machine/data-access/schemas-of-machine-settings";
import { ErrorFromCommandApi, createValidatedCommandExecutor } from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfMachineSettings,
  type PreferenceOfTrialSlots,
  type ResponseOfBackupCreation,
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
  createBackup: async (pathOfParentDirectory: string): Promise<ResponseOfBackupCreation> =>
    await executeMachineCommand<ResponseOfBackupCreation>({
      command: async () => await commands.createBackup(pathOfParentDirectory),
      commandIdentifier: "create_backup",
      commandName: "create backup",
      nameOfResource: "backup",
      schema: SCHEMA_OF_BACKUP_CREATION,
    }),
  getSettings: async (): Promise<MachineSettings> => {
    const response = await executeMachineCommand<ResponseOfMachineSettings>({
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
  restoreBackup: async (pathOfBackupDirectory: string): Promise<void> => {
    await executeMachineCommand<null>({
      command: async () => await commands.restoreBackup(pathOfBackupDirectory),
      commandIdentifier: "restore_backup",
      commandName: "restore backup",
      nameOfResource: "backup",
      schema: z.null(),
    });
  },
  updateTrialSlotPreference: async (
    preference: PreferenceOfTrialSlots,
  ): Promise<MachineSettings> => {
    const response = await executeMachineCommand<ResponseOfMachineSettings>({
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
