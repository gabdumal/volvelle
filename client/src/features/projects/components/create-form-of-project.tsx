import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";

import { navigateWithErrorToast } from "@/lib/navigate-with-error-toast";
import { NameAndDescriptionFields } from "@/shared/forms/components/name-and-description-fields";

import { useCreateMutationOfProject } from "../api/mutations-of-project";
import { rulesOfProject } from "../domain/rules-of-project";
import {
  notifyMutationSuccessOfProject,
  submitFormMutationOfProject,
} from "../lib/form-submission-of-project";
import {
  pathsOfProject,
  presentationOfProject,
} from "../presentation/presentation-of-project";
import {
  formSchemaOfProject,
  type FormValuesOfProject,
} from "../schemas/form-schema-of-project";

const CreateFormOfProject = () => {
  const createProjectMutation = useCreateMutationOfProject();
  const navigate = useNavigate();
  const form = useForm<FormValuesOfProject>({
    defaultValues: {
      description: "",
      name: "",
    },
    resolver: zodResolver(formSchemaOfProject),
  });

  const onSubmit = async (data: FormValuesOfProject) => {
    const project = await submitFormMutationOfProject(
      form,
      () => createProjectMutation.mutateAsync(data),
      "create",
    );

    if (project === null) {
      return;
    }

    form.reset();

    notifyMutationSuccessOfProject(project, "create");

    navigateWithErrorToast(navigate, pathsOfProject.collection, {
      description:
        `The “${project.name}” of ${presentationOfProject.entity.name.singular} was created, but navigation failed. Please return to the ` +
        `${presentationOfProject.entity.name.plural} list.`,
    });
  };

  return (
    <NameAndDescriptionFields
      form={form}
      onCancel={() => {
        navigateWithErrorToast(navigate, pathsOfProject.collection, {
          description:
            `Unable to return to the ${presentationOfProject.entity.name.plural} list. ` +
            "Please try navigating again.",
        });
      }}
      onSubmit={onSubmit}
      rules={rulesOfProject}
      submitLabel="Create"
      submittingLabel="Creating..."
    />
  );
};

export { CreateFormOfProject };
