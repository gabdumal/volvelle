import { z } from "zod";

const minimumLengthOfName = 1;
const maximumLengthOfName = 120;
const minimumLengthOfDescription = 0;
const maximumLengthOfDescription = 4000;

const projectFormSchema = z.object({
  description: z
    .string()
    .min(
      minimumLengthOfDescription,
      `Description must be at least ${minimumLengthOfDescription} characters.`,
    )
    .max(
      maximumLengthOfDescription,
      `Description must be at most ${maximumLengthOfDescription} characters.`,
    ),
  name: z
    .string()
    .trim()
    .min(
      minimumLengthOfName,
      `Name must be at least ${minimumLengthOfName} characters.`,
    )
    .max(
      maximumLengthOfName,
      `Name must be at most ${maximumLengthOfName} characters.`,
    ),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export type { ProjectFormValues };
export { projectFormSchema };
