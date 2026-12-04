import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { SectionOfLudiiDescription } from "@/features/prototypes/components/section-of-ludii-description";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";

interface PropsOfContentOfPrototypeOverview {
  prototype: DtoOfPrototype;
}

const ContentOfPrototypeOverview = ({ prototype }: PropsOfContentOfPrototypeOverview) => (
  <div className="flex min-w-0 flex-col gap-4">
    <SectionOfResourceDetails notes={prototype.notes} />
    <SectionOfLudiiDescription
      content={prototype.content}
      nameOfSourceFile={prototype.nameOfSourceFile}
    />
  </div>
);

export { ContentOfPrototypeOverview };
export type { PropsOfContentOfPrototypeOverview };
