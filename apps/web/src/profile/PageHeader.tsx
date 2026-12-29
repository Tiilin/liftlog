import { ChevronLeft } from "../icons";
import { navigate } from "../router";

export function PageHeader({ title, parent = "/profile" }: { title: string; /** Where Back goes when the page was opened directly, e.g. from a notification. */ parent?: string }) {
  return (
    <header className="flex items-center gap-1">
      <button onClick={() => (history.length > 1 ? history.back() : navigate(parent))} data-back className="-ml-2 flex items-center text-accent" aria-label="Back">
        <ChevronLeft />
      </button>
      <h1 className="text-2xl font-bold">{title}</h1>
    </header>
  );
}
