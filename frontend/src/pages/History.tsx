import { useMemo, useState } from "react";
import { Clock, FileSpreadsheet, FileText, ScanLine, Trash2, UserPlus } from "lucide-react";
import { actions, useCardSnap } from "./Home";

type Entry = ReturnType<typeof useCardSnap>["history"][number];

/* ---------- Page ---------- */
export default function History() {
  const { history } = useCardSnap();
  const [confirmClear, setConfirmClear] = useState(false);

  const groups = useMemo(() => groupByDay(history), [history]);

  return (
    <div className="ht-page">
      <style>{styles}</style>

      <div className="ht-container">
        <header className="ht-header">
          <div>
            <h1 className="ht-title">History</h1>
            <p className="ht-sub">
              {history.length === 0
                ? "Your scans and exports will be listed here"
                : `${history.length} event${history.length === 1 ? "" : "s"} recorded`}
            </p>
          </div>

          {history.length > 0 && (
            <button className="ht-clear" onClick={() => setConfirmClear(true)}>
              <Trash2 size={16} /> Clear history
            </button>
          )}
        </header>

        {history.length === 0 ? (
          <div className="ht-card ht-empty">
            <span className="ht-empty-icon">
              <Clock size={28} />
            </span>
            <p className="ht-empty-title">No history yet</p>
            <p className="ht-empty-text">
              Every card you scan, contact you save and file you export will show up here.
            </p>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="ht-group">
              <h2 className="ht-day">{g.label}</h2>
              <ul className="ht-card ht-list">
                {g.items.map((e) => {
                  const kind = kindOf(e.title);
                  return (
                    <li key={e.id} className="ht-item">
                      <span className={`ht-icon ht-${kind.tone}`}>{kind.icon}</span>
                      <div className="ht-text">
                        <p className="ht-item-title">{e.title}</p>
                        {e.description && <p className="ht-item-desc">{e.description}</p>}
                      </div>
                      <time className="ht-time">{timeOfDay(e.at)}</time>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      {confirmClear && (
        <div className="ht-overlay" onMouseDown={(e) => e.target === e.currentTarget && setConfirmClear(false)}>
          <div className="ht-modal" role="dialog" aria-modal="true">
            <h2 className="ht-modal-title">Clear all history?</h2>
            <p className="ht-modal-text">
              This removes the list of events only. Your saved contacts and the scan and export totals on the
              Home tab stay as they are.
            </p>
            <div className="ht-modal-actions">
              <button className="ht-btn ht-btn-ghost" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
              <button
                className="ht-btn ht-btn-danger"
                onClick={async () => {
  try {
    await actions.clearHistory();
    setConfirmClear(false);
  } catch (error) {
    console.error("Failed to clear history:", error);
    alert("Could not clear history. Please try again.");
  }
}}
              >
                <Trash2 size={16} /> Clear history
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Helpers ---------- */
function kindOf(title: string): { icon: React.ReactNode; tone: "green" | "red" | "blue" | "slate" } {
  if (title.startsWith("Card scanned")) return { icon: <ScanLine size={18} />, tone: "blue" };
  if (title.startsWith("Contact added")) return { icon: <UserPlus size={18} />, tone: "green" };
  if (title.startsWith("Excel")) return { icon: <FileSpreadsheet size={18} />, tone: "green" };
  if (title.startsWith("PDF")) return { icon: <FileText size={18} />, tone: "red" };
  return { icon: <Clock size={18} />, tone: "slate" };
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

function dayLabel(at: number): string {
  const diff = Math.round((startOfDay(Date.now()) - startOfDay(at)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return new Date(at).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const timeOfDay = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function groupByDay(entries: Entry[]) {
  const groups: { label: string; items: Entry[] }[] = [];
  for (const e of entries) {
    const label = dayLabel(e.at);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(e);
    else groups.push({ label, items: [e] });
  }
  return groups;
}

/* ---------- Styles (self-contained) ---------- */
const styles = `
.ht-page{
  --brand:#064e3b; --brand-600:#047857; --brand-50:#ecfdf5; --brand-100:#d1fae5;
  --ink:#0f172a; --ink-2:#475569; --ink-3:#94a3b8; --line:#e5e7eb; --bg:#f6f7f9;
  min-height:100vh;background:var(--bg);color:var(--ink);padding-bottom:110px;box-sizing:border-box;
  font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
}
.ht-page *{box-sizing:border-box}
.ht-page button{font:inherit;cursor:pointer;border:0;background:none;color:inherit;text-align:left}
.ht-container{max-width:820px;margin:0 auto;padding:0 32px}

.ht-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:28px 0 12px}
.ht-title{margin:0;font-size:30px;font-weight:800;letter-spacing:-.02em}
.ht-sub{margin:6px 0 0;font-size:15px;color:var(--ink-2)}
.ht-clear{display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 16px;border-radius:12px;background:#fff;border:1px solid var(--line)!important;font-size:14px;font-weight:600;color:var(--ink-2)!important;flex:none}
.ht-clear:hover{background:#fef2f2;border-color:#fecaca!important;color:#dc2626!important}

.ht-card{background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 1px 2px rgba(15,23,42,.04)}

.ht-group{margin-top:28px}
.ht-day{margin:0 0 12px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--ink-3)}
.ht-list{list-style:none;margin:0;padding:6px}
.ht-item{display:flex;align-items:center;gap:16px;padding:14px 16px;border-radius:12px}
.ht-item + .ht-item{border-top:1px solid #f1f5f9;border-top-left-radius:0;border-top-right-radius:0}
.ht-icon{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center}
.ht-green{background:#ecfdf5;color:#059669}
.ht-red{background:#fef2f2;color:#dc2626}
.ht-blue{background:#eff6ff;color:#2563eb}
.ht-slate{background:#f1f5f9;color:#64748b}
.ht-text{flex:1;min-width:0}
.ht-item-title{margin:0;font-size:15px;font-weight:600}
.ht-item-desc{margin:3px 0 0;font-size:14px;color:var(--ink-2);overflow-wrap:anywhere}
.ht-time{flex:none;font-size:13px;color:var(--ink-3)}

.ht-empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:64px 24px;margin-top:24px}
.ht-empty-icon{width:60px;height:60px;border-radius:50%;background:#f1f5f9;color:var(--ink-3);display:grid;place-items:center;margin-bottom:16px}
.ht-empty-title{margin:0;font-size:17px;font-weight:600}
.ht-empty-text{margin:6px 0 0;font-size:14px;color:var(--ink-2);max-width:360px}

/* Modal */
.ht-overlay{position:fixed;inset:0;z-index:100;background:rgba(15,23,42,.45);display:grid;place-items:center;padding:20px}
.ht-modal{width:100%;max-width:440px;background:#fff;border-radius:18px;padding:28px;box-shadow:0 24px 64px rgba(15,23,42,.25);font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0f172a}
.ht-modal *{box-sizing:border-box}
.ht-modal button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}
.ht-modal-title{margin:0;font-size:20px;font-weight:700}
.ht-modal-text{margin:10px 0 0;font-size:15px;color:#475569;line-height:1.5}
.ht-modal-actions{display:flex;justify-content:flex-end;gap:12px;margin-top:24px}
.ht-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:44px;padding:0 20px;border-radius:12px;font-weight:600;font-size:15px}
.ht-btn-danger{background:#dc2626;color:#fff!important}
.ht-btn-danger:hover{background:#b91c1c}
.ht-btn-ghost{background:#fff;border:1px solid #e5e7eb!important;color:#475569!important}
.ht-btn-ghost:hover{background:#f8fafc}

@media (max-width:640px){
  .ht-container{padding:0 20px}
  .ht-header{flex-direction:column}
  .ht-modal-actions{flex-direction:column-reverse}
  .ht-btn{width:100%}
}
`;
