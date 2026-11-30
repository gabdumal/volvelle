import { NavigatorForHistory } from "@/shared/components/navigation/navigator-for-history";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";

const HeaderOfApp = () => (
  <header className="flex h-12 w-full min-w-0 shrink-0 items-center gap-2 transition-[width,height] ease-linear">
    <div className="flex w-full min-w-0 items-stretch gap-2 px-4">
      <div className="mr-2 -ml-1 flex shrink-0 items-center gap-2">
        <SidebarTrigger />
        <NavigatorForHistory />
      </div>
    </div>
  </header>
);

export { HeaderOfApp };
