const navigation = [
  { label: "Home", symbol: "\u2302", active: true },
  { label: "Company memory", symbol: "\u25c7" },
  { label: "Workflows", symbol: "\u21c4" },
  { label: "Connections", symbol: "\u2295" },
  { label: "Activity", symbol: "\u25f4" },
];

const suggestions = [
  {
    title: "Catch me up",
    description: "Summarize what changed across the company today.",
  },
  {
    title: "Find company knowledge",
    description: "Ask across policies, conversations, files, and tools.",
  },
  {
    title: "Run a workflow",
    description: "Coordinate a task across connected business systems.",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#f4f4f0] text-[#171714]">
      <div className="mx-auto flex min-h-screen max-w-[1600px]">
        <aside className="hidden w-72 shrink-0 border-r border-black/8 bg-[#edede7] p-5 lg:flex lg:flex-col">
          <div className="flex items-center gap-3 px-2">
            <div className="grid size-9 place-items-center rounded-xl bg-[#171714] text-sm font-semibold text-white">
              A
            </div>
            <div>
              <p className="font-semibold tracking-tight">Avatar</p>
              <p className="text-xs text-black/45">Company intelligence</p>
            </div>
          </div>

          <button
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-[#171714] px-4 py-3 text-sm font-medium text-white transition hover:bg-black"
            type="button"
          >
            <span aria-hidden="true">+</span>
            New conversation
          </button>

          <nav aria-label="Primary" className="mt-7 space-y-1">
            {navigation.map((item) => (
              <a
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
                  item.active
                    ? "bg-white font-medium shadow-sm"
                    : "text-black/58 hover:bg-white/60 hover:text-black"
                }`}
                href="#"
                key={item.label}
              >
                <span aria-hidden="true" className="w-5 text-center text-base">
                  {item.symbol}
                </span>
                {item.label}
              </a>
            ))}
          </nav>

          <div className="mt-auto rounded-xl border border-black/8 bg-white/65 p-4">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-emerald-500" />
              <p className="text-xs font-medium">Foundation ready</p>
            </div>
            <p className="mt-2 text-xs leading-5 text-black/48">
              Connectors, memory, and actions will be added during the build
              sprint.
            </p>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 items-center justify-between border-b border-black/8 bg-white/55 px-5 backdrop-blur md:px-8">
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-[#171714] text-xs font-semibold text-white lg:hidden">
                A
              </div>
              <div>
                <p className="text-sm font-medium">Company workspace</p>
                <p className="text-xs text-black/42">Internal</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs text-black/55 sm:inline-flex">
                0 tools connected
              </span>
              <div className="grid size-8 place-items-center rounded-full bg-[#dbd9cf] text-xs font-semibold">
                EU
              </div>
            </div>
          </header>

          <div className="flex flex-1 flex-col px-5 py-10 md:px-10 md:py-14">
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center">
              <div className="mb-9 text-center">
                <div className="mx-auto mb-5 grid size-12 place-items-center rounded-2xl bg-[#171714] text-lg font-semibold text-white shadow-lg shadow-black/10">
                  A
                </div>
                <h1 className="text-3xl font-semibold tracking-[-0.04em] md:text-4xl">
                  What should Avatar handle?
                </h1>
                <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-black/52 md:text-base">
                  One shared company assistant for knowledge, coordination, and
                  action across every connected tool.
                </p>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                {suggestions.map((suggestion) => (
                  <button
                    className="rounded-2xl border border-black/8 bg-white/75 p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-black/16 hover:bg-white hover:shadow-md"
                    key={suggestion.title}
                    type="button"
                  >
                    <span className="text-sm font-medium">
                      {suggestion.title}
                    </span>
                    <span className="mt-1.5 block text-xs leading-5 text-black/48">
                      {suggestion.description}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mx-auto mt-10 w-full max-w-3xl">
              <form className="rounded-2xl border border-black/10 bg-white p-3 shadow-[0_12px_40px_rgba(0,0,0,0.06)]">
                <label className="sr-only" htmlFor="message">
                  Message Avatar
                </label>
                <textarea
                  className="min-h-20 w-full resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-black/34"
                  id="message"
                  name="message"
                  placeholder="Ask Avatar anything about your company..."
                  rows={3}
                />
                <div className="flex items-center justify-between border-t border-black/6 pt-3">
                  <button
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-black/52 transition hover:bg-black/5 hover:text-black"
                    type="button"
                  >
                    + Add context
                  </button>
                  <button
                    aria-label="Send message"
                    className="grid size-8 place-items-center rounded-lg bg-[#171714] text-sm text-white transition hover:bg-black"
                    type="submit"
                  >
                    <span aria-hidden="true">↑</span>
                  </button>
                </div>
              </form>
              <p className="mt-3 text-center text-[11px] text-black/38">
                Avatar will ask for approval before taking sensitive actions.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
