import { EMPTY } from "@/shared/lib/utils";

const getDescriptionOfEntity = (description: string): string =>
  description.length > EMPTY ? description : "No description provided.";

export { getDescriptionOfEntity };
