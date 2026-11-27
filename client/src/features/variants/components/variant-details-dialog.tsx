import { type ChangeEvent, useState } from "react";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { ApiErrorOfVariant } from "@/features/variants/api/variant.api";
import { useUpdateAnnotationsMutationOfVariant } from "@/features/variants/api/variant.mutations";
import {
  VariantOptionBadges,
  VariantOriginBadges,
} from "@/features/variants/components/variant-display";
import { labelOfVariantOrigin } from "@/features/variants/variant.utils";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { countGraphemes } from "@/shared/lib/strings";

interface PropsOfVariantDetailsDialog {
  onOpenChange: (open: boolean) => void;
  variant: DtoOfVariant;
}

interface PropsOfVariantAnnotationFields {
  areNotesWithinLimit: boolean;
  isNameWithinLimit: boolean;
  isPending: boolean;
  name: string;
  nameError: string | null;
  notes: string;
  notesError: string | null;
  onNameChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onNotesChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
}

interface PropsOfVariantConfigurationDetails {
  variant: DtoOfVariant;
}

const EMPTY_COLLECTION_LENGTH = 0;
const ROWS_OF_NOTES = 4;

const VariantAnnotationFields = ({
  areNotesWithinLimit,
  isNameWithinLimit,
  isPending,
  name,
  nameError,
  notes,
  notesError,
  onNameChange,
  onNotesChange,
}: PropsOfVariantAnnotationFields) => (
  <div className="grid gap-4">
    <div className="grid gap-1.5">
      <label className="text-sm font-medium" htmlFor="variant-name">
        Name <span className="font-normal text-muted-foreground">(optional)</span>
      </label>
      <Input
        aria-invalid={nameError !== null}
        autoComplete="off"
        disabled={isPending}
        id="variant-name"
        onChange={onNameChange}
        placeholder="Add a name"
        value={name}
      />
      <p className="text-xs text-muted-foreground">
        <span className={isNameWithinLimit ? "" : "text-destructive"}>
          {countGraphemes(name.trim())}/{RULES_OF_VARIANT.name.maxGraphemes} characters.
        </span>{" "}
        Names must be unique within this prototype. Clear the field to leave this variant unnamed.
      </p>
      {nameError === null ? null : <p className="text-xs text-destructive">{nameError}</p>}
    </div>

    <div className="grid gap-1.5">
      <label className="text-sm font-medium" htmlFor="variant-notes">
        Notes
      </label>
      <Textarea
        aria-invalid={notesError !== null}
        disabled={isPending}
        id="variant-notes"
        onChange={onNotesChange}
        placeholder="Add context about this variant…"
        rows={ROWS_OF_NOTES}
        value={notes}
      />
      <p
        className={
          areNotesWithinLimit ? "text-xs text-muted-foreground" : "text-xs text-destructive"
        }
      >
        {countGraphemes(notes)}/{RULES_OF_VARIANT.notes.maxGraphemes} characters
      </p>
      {notesError === null ? null : <p className="text-xs text-destructive">{notesError}</p>}
    </div>
  </div>
);

const VariantConfigurationDetails = ({ variant }: PropsOfVariantConfigurationDetails) => {
  const metadataDetails = [
    variant.gameMetadata.name,
    variant.gameMetadata.playerCount === null
      ? null
      : `${variant.gameMetadata.playerCount} players`,
    variant.gameMetadata.boardSiteCount === null
      ? null
      : `${variant.gameMetadata.boardSiteCount} board sites`,
  ]
    .filter((detail): detail is string => detail !== null)
    .join(" · ");
  const metadataLabel =
    metadataDetails.length > EMPTY_COLLECTION_LENGTH ? metadataDetails : "Not available";

  return (
    <section aria-labelledby="variant-configuration-heading" className="grid gap-2">
      <h3 className="text-sm font-semibold" id="variant-configuration-heading">
        Compiled configuration
      </h3>
      <div className="grid gap-2 rounded-2xl border p-3">
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <span className="text-xs text-muted-foreground">Primary origin</span>
          <span className="text-sm">{labelOfVariantOrigin(variant.primaryOrigin)}</span>
        </div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <span className="text-xs text-muted-foreground">All origins</span>
          <VariantOriginBadges origins={variant.origins} />
        </div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <span className="text-xs text-muted-foreground">Effective options</span>
          {variant.effectiveOptions.length > EMPTY_COLLECTION_LENGTH ? (
            <VariantOptionBadges options={variant.effectiveOptions} />
          ) : (
            <span className="text-sm text-muted-foreground">Default options</span>
          )}
        </div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <span className="text-xs text-muted-foreground">Game metadata</span>
          <span className="text-sm">{metadataLabel}</span>
        </div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <span className="text-xs text-muted-foreground">Fingerprint</span>
          <code className="text-xs break-all text-muted-foreground">{variant.fingerprint}</code>
        </div>
      </div>
    </section>
  );
};

const VariantDetailsDialog = ({ onOpenChange, variant }: PropsOfVariantDetailsDialog) => {
  const [name, setName] = useState(variant.name ?? "");
  const [notes, setNotes] = useState(variant.notes);
  const mutation = useUpdateAnnotationsMutationOfVariant();
  const trimmedName = name.trim();
  const normalizedName = trimmedName.length > EMPTY_COLLECTION_LENGTH ? trimmedName : null;
  const hasChanges = normalizedName !== variant.name || notes !== variant.notes;
  const isNameWithinLimit = countGraphemes(name.trim()) <= RULES_OF_VARIANT.name.maxGraphemes;
  const areNotesWithinLimit = countGraphemes(notes) <= RULES_OF_VARIANT.notes.maxGraphemes;
  const nameError =
    mutation.error instanceof ApiErrorOfVariant && mutation.error.field === "name"
      ? mutation.error.message
      : null;
  const notesError =
    mutation.error instanceof ApiErrorOfVariant && mutation.error.field === "notes"
      ? mutation.error.message
      : null;
  const generalError =
    mutation.error !== null && nameError === null && notesError === null
      ? mutation.error.message
      : null;

  const handleNameChange = (event: ChangeEvent<HTMLInputElement>): void => {
    mutation.reset();
    setName(event.currentTarget.value);
  };

  const handleNotesChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
    mutation.reset();
    setNotes(event.currentTarget.value);
  };

  const handleOpenChange = (nextOpen: boolean): void => {
    if (mutation.isPending && !nextOpen) {
      return;
    }
    onOpenChange(nextOpen);
  };

  const handleClose = (): void => {
    onOpenChange(false);
  };

  const handleSave = (): void => {
    mutation
      .mutateAsync({
        idOfPrototype: variant.idOfPrototype,
        idOfVariant: variant.id,
        name: normalizedName,
        notes,
      })
      .then(() => {
        onOpenChange(false);
      })
      .catch(() => {
        // Keep the dialog open and show the command error next to the form.
      });
  };

  return (
    <Dialog onOpenChange={handleOpenChange} open>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[min(48rem,calc(100vw-2rem))] max-w-2xl gap-4 overflow-y-auto"
        showCloseButton={!mutation.isPending}
      >
        <DialogHeader>
          <DialogTitle>Variant details</DialogTitle>
          <DialogDescription>
            Edit the name and notes. The compiled configuration and its Ludii provenance are
            read-only.
          </DialogDescription>
        </DialogHeader>

        <VariantAnnotationFields
          areNotesWithinLimit={areNotesWithinLimit}
          isNameWithinLimit={isNameWithinLimit}
          isPending={mutation.isPending}
          name={name}
          nameError={nameError}
          notes={notes}
          notesError={notesError}
          onNameChange={handleNameChange}
          onNotesChange={handleNotesChange}
        />
        <VariantConfigurationDetails variant={variant} />

        {generalError === null ? null : (
          <p aria-live="polite" className="text-sm text-destructive">
            {generalError}
          </p>
        )}

        <DialogFooter>
          <Button disabled={mutation.isPending} onClick={handleClose} variant="outline">
            Close
          </Button>
          <Button
            disabled={
              !hasChanges || !isNameWithinLimit || !areNotesWithinLimit || mutation.isPending
            }
            onClick={handleSave}
          >
            {mutation.isPending ? "Saving…" : "Save details"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export { VariantDetailsDialog };
