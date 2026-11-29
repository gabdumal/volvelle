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
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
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
}: PropsOfVariantAnnotationFields) => {
  const isNameInvalid = !isNameWithinLimit || nameError !== null;
  const isNotesInvalid = !areNotesWithinLimit || notesError !== null;

  return (
    <FieldGroup className="gap-4">
      <Field data-invalid={isNameInvalid}>
        <FieldContent>
          <FieldLabel htmlFor="variant-name">
            Name <span className="font-normal text-muted-foreground">(optional)</span>
          </FieldLabel>
        </FieldContent>
        <Input
          aria-describedby={
            nameError === null
              ? "variant-name-description"
              : "variant-name-description variant-name-error"
          }
          aria-invalid={isNameInvalid}
          autoComplete="off"
          disabled={isPending}
          id="variant-name"
          onChange={onNameChange}
          placeholder="Add a name"
          value={name}
        />
        <FieldDescription
          className={isNameWithinLimit ? "" : "text-destructive"}
          id="variant-name-description"
        >
          {countGraphemes(name.trim())}/{RULES_OF_VARIANT.name.maxGraphemes} graphemes. Names must
          be unique within this prototype. Clear the field to leave this variant unnamed.
        </FieldDescription>
        {nameError === null ? null : <FieldError id="variant-name-error">{nameError}</FieldError>}
      </Field>

      <Field data-invalid={isNotesInvalid}>
        <FieldContent>
          <FieldLabel htmlFor="variant-notes">Notes</FieldLabel>
        </FieldContent>
        <Textarea
          aria-describedby={
            notesError === null
              ? "variant-notes-description"
              : "variant-notes-description variant-notes-error"
          }
          aria-invalid={isNotesInvalid}
          disabled={isPending}
          id="variant-notes"
          onChange={onNotesChange}
          placeholder="Add context about this variant…"
          rows={ROWS_OF_NOTES}
          value={notes}
        />
        <FieldDescription
          className={areNotesWithinLimit ? "" : "text-destructive"}
          id="variant-notes-description"
        >
          {countGraphemes(notes)}/{RULES_OF_VARIANT.notes.maxGraphemes} graphemes
        </FieldDescription>
        {notesError === null ? null : (
          <FieldError id="variant-notes-error">{notesError}</FieldError>
        )}
      </Field>
    </FieldGroup>
  );
};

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
      <Card size="sm">
        <CardContent>
          <dl className="grid gap-3">
            <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
              <dt className="text-xs text-muted-foreground">Primary origin</dt>
              <dd className="text-sm">{labelOfVariantOrigin(variant.primaryOrigin)}</dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
              <dt className="text-xs text-muted-foreground">All origins</dt>
              <dd>
                <VariantOriginBadges origins={variant.origins} />
              </dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
              <dt className="text-xs text-muted-foreground">Effective options</dt>
              <dd>
                {variant.effectiveOptions.length > EMPTY_COLLECTION_LENGTH ? (
                  <VariantOptionBadges options={variant.effectiveOptions} />
                ) : (
                  <span className="text-sm text-muted-foreground">Default options</span>
                )}
              </dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
              <dt className="text-xs text-muted-foreground">Game metadata</dt>
              <dd className="text-sm">{metadataLabel}</dd>
            </div>
            <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
              <dt className="text-xs text-muted-foreground">Fingerprint</dt>
              <dd>
                <code className="text-xs break-all text-muted-foreground">
                  {variant.fingerprint}
                </code>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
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
          <Alert variant="destructive">
            <AlertDescription>{generalError}</AlertDescription>
          </Alert>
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
