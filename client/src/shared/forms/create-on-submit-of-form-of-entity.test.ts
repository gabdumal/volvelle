import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { toast } from "@/shared/components/ui/toast";
import { createOnSubmitOfFormOfEntity } from "@/shared/forms/create-on-submit-of-form-of-entity";

const NAMES_OF_VARIANT = {
  indefiniteArticle: "a",
  plural: "variants",
  singular: "variant",
} as const;

interface VariantWithoutName {
  id: string;
  label: string;
  name: string | null;
}

const VARIANT_WITHOUT_NAME: VariantWithoutName = {
  id: "variant-1",
  label: "Fast setup · Three pieces",
  name: null,
};

const VALUE_OF_FORM = { name: "" };
const FIELDS_OF_FORM = ["name"] as const;
const EXPECTED_COUNT_OF_TOASTS = 1;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createOnSubmitOfFormOfEntity", () => {
  it("uses the supplied record label when the entity has no required name", async () => {
    const toastAdd = vi.spyOn(toast, "add");
    const onSuccess = vi.fn(async () => await Promise.resolve("success"));
    const submit = async () => await Promise.resolve(VARIANT_WITHOUT_NAME);
    const handleSubmit = createOnSubmitOfFormOfEntity<
      typeof VALUE_OF_FORM,
      typeof VARIANT_WITHOUT_NAME,
      (typeof FIELDS_OF_FORM)[number]
    >({
      allowedFields: FIELDS_OF_FORM,
      getNameOfRecord: (variant) => variant.name ?? variant.label,
      mode: "edit",
      namesOfEntity: NAMES_OF_VARIANT,
      onSuccess,
      submit,
    });

    const setFieldError = vi.fn<(field: "name", message: string) => void>();
    await handleSubmit({ setFieldError, value: VALUE_OF_FORM });

    expect(onSuccess).toHaveBeenCalledWith(VARIANT_WITHOUT_NAME);
    expect(toastAdd).toHaveBeenCalledTimes(EXPECTED_COUNT_OF_TOASTS);
    const optionsOfToast = toastAdd.mock.calls[0]?.[0];
    expect(optionsOfToast.description).toContain(VARIANT_WITHOUT_NAME.label);
  });

  it("can suppress the success notification when the requested entity already exists", async () => {
    const toastAdd = vi.spyOn(toast, "add");
    const onSuccess = vi.fn(async () => await Promise.resolve("success"));
    const submit = async () => await Promise.resolve(VARIANT_WITHOUT_NAME);
    const handleSubmit = createOnSubmitOfFormOfEntity<
      typeof VALUE_OF_FORM,
      typeof VARIANT_WITHOUT_NAME,
      (typeof FIELDS_OF_FORM)[number]
    >({
      allowedFields: FIELDS_OF_FORM,
      getNameOfRecord: (variant) => variant.name ?? variant.label,
      mode: "create",
      namesOfEntity: NAMES_OF_VARIANT,
      onSuccess,
      shouldNotifySuccess: () => false,
      submit,
    });

    const setFieldError = vi.fn<(field: "name", message: string) => void>();
    await handleSubmit({ setFieldError, value: VALUE_OF_FORM });

    expect(onSuccess).toHaveBeenCalledWith(VARIANT_WITHOUT_NAME);
    expect(toastAdd).not.toHaveBeenCalled();
  });

  it("uses the supplied record label when success navigation fails", async () => {
    const toastAdd = vi.spyOn(toast, "add");
    const submit = async () => await Promise.resolve(VARIANT_WITHOUT_NAME);
    const handleSubmit = createOnSubmitOfFormOfEntity<
      typeof VALUE_OF_FORM,
      typeof VARIANT_WITHOUT_NAME,
      (typeof FIELDS_OF_FORM)[number]
    >({
      allowedFields: FIELDS_OF_FORM,
      getNameOfRecord: (variant) => variant.name ?? variant.label,
      mode: "edit",
      namesOfEntity: NAMES_OF_VARIANT,
      onSuccess: async () => await Promise.reject(new Error("Navigation failed")),
      submit,
    });

    const setFieldError = vi.fn<(field: "name", message: string) => void>();
    await handleSubmit({ setFieldError, value: VALUE_OF_FORM });

    expect(toastAdd).toHaveBeenCalledTimes(EXPECTED_COUNT_OF_TOASTS);
    const optionsOfToast = toastAdd.mock.calls[0]?.[0];
    expect(optionsOfToast.description).toContain(VARIANT_WITHOUT_NAME.label);
    expect(optionsOfToast.type).toBe("warning");
  });

  it("maps recognized server field errors to their allowed form field", async () => {
    const toastAdd = vi.spyOn(toast, "add");
    const error = new Error("The name is already in use");
    const submit = async () => await Promise.reject(error);
    const setFieldError = vi.fn<(field: "name", message: string) => void>();
    const handleSubmit = createOnSubmitOfFormOfEntity<
      typeof VALUE_OF_FORM,
      typeof VARIANT_WITHOUT_NAME,
      (typeof FIELDS_OF_FORM)[number]
    >({
      allowedFields: FIELDS_OF_FORM,
      getNameOfRecord: (variant) => variant.name ?? variant.label,
      getServerFieldError: (cause) =>
        cause === error ? { field: "name", message: error.message } : null,
      mode: "edit",
      namesOfEntity: NAMES_OF_VARIANT,
      onSuccess: async () => await Promise.resolve("success"),
      submit,
    });

    await handleSubmit({ setFieldError, value: VALUE_OF_FORM });

    expect(setFieldError).toHaveBeenCalledWith("name", error.message);
    expect(toastAdd).not.toHaveBeenCalled();
  });

  it("propagates general submission failures for persistent form-level feedback", async () => {
    const toastAdd = vi.spyOn(toast, "add");
    const error = new Error("The update failed");
    const submit = async () => await Promise.reject(error);
    const handleSubmit = createOnSubmitOfFormOfEntity<
      typeof VALUE_OF_FORM,
      typeof VARIANT_WITHOUT_NAME,
      (typeof FIELDS_OF_FORM)[number]
    >({
      allowedFields: FIELDS_OF_FORM,
      getNameOfRecord: (variant) => variant.name ?? variant.label,
      mode: "edit",
      namesOfEntity: NAMES_OF_VARIANT,
      onSuccess: async () => await Promise.resolve("success"),
      submit,
    });

    const setFieldError = vi.fn<(field: "name", message: string) => void>();
    await expect(handleSubmit({ setFieldError, value: VALUE_OF_FORM })).rejects.toBe(error);

    expect(toastAdd).not.toHaveBeenCalled();
  });
});
