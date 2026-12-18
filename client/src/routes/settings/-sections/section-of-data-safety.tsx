import { useMutation } from "@tanstack/react-query";
import { ask, open } from "@tauri-apps/plugin-dialog";

import { apiOfMachine } from "@/features/machine/data-access/api-of-machine";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldSet,
  FieldTitle,
} from "@/shared/components/ui/field";

const SectionOfDataSafety = () => {
  const mutationOfBackupCreation = useMutation({
    mutationFn: async () => {
      const pathOfParentDirectory = await open({
        directory: true,
        multiple: false,
        title: "Choose a folder for the Volvelle backup",
      });
      if (typeof pathOfParentDirectory !== "string") {
        return null;
      }
      return await apiOfMachine.createBackup(pathOfParentDirectory);
    },
  });

  const mutationOfBackupRestoration = useMutation({
    mutationFn: async () => {
      const pathOfBackupDirectory = await open({
        directory: true,
        multiple: false,
        title: "Select a Volvelle backup folder",
      });
      if (typeof pathOfBackupDirectory !== "string") {
        return false;
      }

      const shouldRestore = await ask(
        "Restoring this backup replaces the current Projects, Prototypes, Variants, Simulations, Trial results, and machine settings. Volvelle will restart to apply it. Any currently running Trials will be stopped and reconciled during startup. Continue?",
        { kind: "warning", title: "Restore Volvelle backup" },
      );
      if (!shouldRestore) {
        return false;
      }

      await apiOfMachine.restoreBackup(pathOfBackupDirectory);
      return true;
    },
  });

  const backupReceipt = mutationOfBackupCreation.data;

  return (
    <Section title="Data safety">
      <FieldSet>
        <Field>
          <FieldTitle>Create backup</FieldTitle>
          <FieldDescription>
            Save both Volvelle databases and machine settings in a new, independently validated
            backup folder. Backups are not encrypted, so store them somewhere private.
          </FieldDescription>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={mutationOfBackupCreation.isPending}
              onClick={() => {
                mutationOfBackupCreation.mutate();
              }}
            >
              {mutationOfBackupCreation.isPending ? "Creating backup…" : "Create backup"}
            </Button>
            {backupReceipt === null || typeof backupReceipt === "undefined" ? null : (
              <span className="text-sm text-muted-foreground">
                Created {backupReceipt.directoryName}.
              </span>
            )}
          </div>
          {mutationOfBackupCreation.error ? (
            <FieldError>{mutationOfBackupCreation.error.message}</FieldError>
          ) : null}
        </Field>
      </FieldSet>

      <FieldSet>
        <Field>
          <FieldTitle>Restore backup</FieldTitle>
          <FieldDescription>
            Validate a backup before replacing the current data. Restoration is completed during an
            application restart, before either database is opened.
          </FieldDescription>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={mutationOfBackupRestoration.isPending}
              onClick={() => {
                mutationOfBackupRestoration.mutate();
              }}
              variant="outline"
            >
              {mutationOfBackupRestoration.isPending ? "Preparing restore…" : "Restore from backup"}
            </Button>
          </div>
          {mutationOfBackupRestoration.error ? (
            <FieldError>{mutationOfBackupRestoration.error.message}</FieldError>
          ) : null}
        </Field>
      </FieldSet>
    </Section>
  );
};

export { SectionOfDataSafety };
