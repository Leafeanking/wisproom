import { Code2, Database, FileCode2, Terminal } from "lucide-react";
import { TEST_IDS, type RuntimeTemplate } from "../../shared/contracts";

interface EmptyRoomTemplatePickerProps {
  onSelectTemplate: (template: RuntimeTemplate) => void;
}

const STARTER_OPTIONS: Array<{
  id: RuntimeTemplate;
  title: string;
  description: string;
  icon: typeof Terminal;
}> = [
  {
    id: "python",
    title: "Python 3.12",
    description: "Pyodide Web Worker + Ruff linting (main.py, utils.py)",
    icon: Terminal,
  },
  {
    id: "ts-console",
    title: "TypeScript / JS Console",
    description: "esbuild + isolated sandbox Worker (index.ts, math.ts)",
    icon: FileCode2,
  },
  {
    id: "react-preview",
    title: "React + CSS Live Preview",
    description: "Multi-file JSX/TSX preview sandbox (App.tsx, styles.css)",
    icon: Code2,
  },
  {
    id: "postgres",
    title: "PostgreSQL Sandbox",
    description: "PGlite WASM with deterministic reset (schema.sql, query.sql)",
    icon: Database,
  },
];

export function EmptyRoomTemplatePicker({
  onSelectTemplate,
}: EmptyRoomTemplatePickerProps) {
  return (
    <div
      data-testid={TEST_IDS.emptyRoomPicker}
      className="absolute inset-0 z-20 flex items-center justify-center bg-neutral-950/92 backdrop-blur-xs p-6"
    >
      <div className="w-full max-w-xl rounded-xl border border-neutral-800 bg-neutral-900 p-6 shadow-2xl space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-neutral-100">
            Room is empty or expired
          </h2>
          <p className="text-xs leading-relaxed text-neutral-400">
            Idle rooms automatically wipe after 30 minutes of inactivity. Pick a
            starter environment below to initialize this workspace for everyone
            in the room.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {STARTER_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={TEST_IDS.emptyRoomSeedBtn(opt.id)}
                onClick={() => onSelectTemplate(opt.id)}
                className="text-left rounded-lg border border-neutral-800 bg-neutral-950 hover:border-sky-500/50 hover:bg-neutral-900/90 p-3.5 transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-100">
                  <Icon className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                  <span>{opt.title}</span>
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-400">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
