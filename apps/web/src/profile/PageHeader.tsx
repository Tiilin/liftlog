import { ChevronLeft } from "../icons";
import { navigate } from "../router";

export function PageHeader({ title }: { title: string }) {
  return (
    <header className="flex items-center gap-1 pr-12">
      <button onClick={() => (history.length > 1 ? history.back() : navigate("/profile"))} className="-ml-2 flex items-center text-accent" aria-label="Back">
        <ChevronLeft />
      </button>
      <h1 className="text-2xl font-bold">{title}</h1>
    </header>
  );
}
