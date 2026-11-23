import { type ChangeEvent, useId, useState } from "react";

import { Button } from "@/shared/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { InputGroup, InputGroupTextarea } from "@/shared/components/ui/input-group";
import { EMPTY } from "@/shared/lib/utils";

const ROWS_OF_LUDEME_SOURCE_PREVIEW = 12;

interface PropsOfInputForLudemeOfPrototype {
  error?: string;
  onChange: (value: string) => void;
  value: string;
}

const InputForLudemeOfPrototype = ({
  error,
  onChange,
  value,
}: PropsOfInputForLudemeOfPrototype) => {
  const id = useId();
  const [fileName, setFileName] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  let errorMessage = readError;

  if (typeof error === "string") {
    if (error.length > EMPTY) {
      errorMessage = error;
    }
  }

  const handleFile = async (file: File) => {
    setReadError(null);

    const extension = file.name.toLocaleLowerCase().split(".").pop();

    if (!["lud"].includes(extension ?? "")) {
      setFileName(null);
      onChange("");
      setReadError("Choose a .lud source file.");
      return;
    }

    try {
      const source = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());

      if (source.trim().length === EMPTY) {
        setFileName(null);
        onChange("");
        setReadError("The selected file is empty.");
        return;
      }

      setFileName(file.name);
      onChange(source);
    } catch {
      setFileName(null);
      onChange("");
      setReadError("The file could not be decoded as valid UTF-8 text.");
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";

    if (selectedFile === null) {
      return;
    }

    handleFile(selectedFile).catch(() => {
      setReadError("The selected file could not be read.");
    });
  };

  const handleClear = () => {
    setFileName(null);
    onChange("");
  };

  return (
    <Field data-invalid={errorMessage !== null}>
      <FieldContent>
        <FieldLabel htmlFor={`${id}-file`}>Ludeme source</FieldLabel>
        <FieldDescription>
          Select a .lud file. Its text content will be saved with the prototype.
        </FieldDescription>
      </FieldContent>
      <Input
        accept=".lud,text/plain"
        aria-invalid={errorMessage !== null}
        id={`${id}-file`}
        onChange={handleFileChange}
        type="file"
      />
      {fileName === null ? null : (
        <div className="flex items-center justify-between gap-3">
          <FieldDescription className="min-w-0 truncate">Selected: {fileName}</FieldDescription>
          <Button onClick={handleClear} size="sm" type="button" variant="ghost">
            Clear
          </Button>
        </div>
      )}
      <InputGroup>
        <InputGroupTextarea
          aria-invalid={errorMessage !== null}
          className="font-mono text-xs"
          onChange={(event) => {
            onChange(event.currentTarget.value);
          }}
          placeholder="Select a Ludii source file..."
          rows={ROWS_OF_LUDEME_SOURCE_PREVIEW}
          value={value}
        />
      </InputGroup>
      {errorMessage === null ? null : <FieldError errors={[{ message: errorMessage }]} />}
    </Field>
  );
};

export { InputForLudemeOfPrototype };
