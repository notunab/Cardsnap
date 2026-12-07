import { useEffect, useState } from "react";
import { Download, Info, SlidersHorizontal, Trash2, Database } from "lucide-react";
import { actions, useCardSnap } from "./Home";

/* ---------- Preferences (saved in this browser) ---------- */
type Prefs = {
  autoSave: boolean;
  confirmDelete: boolean;
  showEmail: boolean;
};

const DEFAULTS: Prefs = { autoSave: true, confirmDelete: true, showEmail: true };
const KEY = "cardsnap:prefs";

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

/* ---------- Page ---------- */
export default function Settings() {
  const { contacts } = useCardSnap();
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [clearing, setClearing] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      /* storage unavailable – ignore */
    }
  }, [prefs]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const toggle = (k: keyof Prefs) => setPrefs((p) => ({ ...p, [k]: !p[k] }));

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Name", "Designation", "Company", "Phone", "Email"],
      ...contacts.map((c) => [c.name, c.designation, c.company, c.phone, c.email]),
    ];
    const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "cardsnap-contacts.csv";
    a.click();
    URL.revokeObjectURL(url);
    setToast("Contacts exported");
  };

  const clearAll = () => {
    contacts.forEach((c) => actions.deleteContact(c.id));
    setClearing(false);
    setToast("All contacts deleted");
  };

  return (
    <div className="st-page">
      <style>{styles}</style>

      <div className="st-container">
        <header className="st-header">
          <h1 className="st-title">Settings</h1>
          <p className="st-sub">Manage how CardSnap works and what it stores.</p>
        </header>

        {/* Preferences */}
        <section className="st-card">
          <h2 className="st-section">
            <SlidersHorizontal size={18} /> Preferences
          </h2>

          <Row
            title="Save scanned cards automatically"
            text="Add a card to Contacts right after it is scanned."
            on={prefs.autoSave}
            onToggle={() => toggle("autoSave")}
          />
          <Row
            title="Ask before deleting"
            text="Show a confirmation before a contact is removed."
            on={prefs.confirmDelete}
            onToggle={() => toggle("confirmDelete")}
          />
          <Row
            title="Show email on contact cards"
            text="Display the email address under each contact."
            on={prefs.showEmail}
            onToggle={() => toggle("showEmail")}
          />
        </section>

        {/* Data */}
        <section className="st-card">
          <h2 className="st-section">
            <Database size={18} /> Your data
          </h2>

          <div className="st-row">
            <div className="st-row-text">
              <p className="st-row-title">Export contacts</p>
              <p className="st-row-desc">
                Download all {contacts.length} contact{contacts.length === 1 ? "" : "s"} as a CSV file.
              </p>
            </div>
            <button className="st-btn st-btn-ghost" onClick={exportCsv} disabled={contacts.length === 0}>
              <Download size={16} /> Export CSV
            </button>
          </div>

          <div className="st-row">
            <div className="st-row-text">
              <p className="st-row-title">Delete all contacts</p>
              <p className="st-row-desc">Permanently removes every saved contact. This can't be undone.</p>
            </div>
            <button className="st-btn st-btn-danger-ghost" onClick={() => setClearing(true)} disabled={contacts.length === 0}>
              <Trash2 size={16} /> Delete all
            </button>
          </div>
        </section>

        {/* About */}
        <section className="st-card">
          <h2 className="st-section">
            <Info size={18} /> About
          </h2>
          <div className="st-row">
            <div className="st-row-text">
              <p className="st-row-title">CardSnap</p>
              <p className="st-row-desc">Scan · Extract · Organize</p>
            </div>
            <span className="st-badge">v1.0.0</span>
          </div>
        </section>
      </div>

      {clearing && (
        <div className="st-overlay" onMouseDown={(e) => e.target === e.currentTarget && setClearing(false)}>
          <div className="st-modal" role="dialog" aria-modal="true">
            <h2 className="st-modal-title">Delete all contacts?</h2>
            <p className="st-modal-text">
              <strong>{contacts.length}</strong> contact{contacts.length === 1 ? "" : "s"} will be removed. This can't be
              undone.
            </p>
            <div className="st-modal-actions">
              <button className="st-btn st-btn-ghost" onClick={() => setClearing(false)}>
                Cancel
              </button>
              <button className="st-btn st-btn-danger" onClick={clearAll}>
                <Trash2 size={16} /> Delete all
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="st-toast">{toast}</div>}
    </div>
  );
}

/* ---------- Toggle row ---------- */
function Row({
  title,
  text,
  on,
  onToggle,
}: {
  title: string;
  text: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="st-row">
      <div className="st-row-text">
        <p className="st-row-title">{title}</p>
        <p className="st-row-desc">{text}</p>
      </div>
      <button
        className={`st-switch ${on ? "st-on" : ""}`}
        role="switch"
        aria-checked={on}
        aria-label={title}
        onClick={onToggle}
      >
        <span />
      </button>
    </div>
  );
}

/* ---------- Styles (self-contained) ---------- */
const styles = `
.st-page{
  --brand:#064e3b; --brand-600:#047857; --brand-50:#ecfdf5; --brand-100:#d1fae5;
  --ink:#0f172a; --ink-2:#475569; --ink-3:#94a3b8; --line:#e5e7eb; --bg:#f6f7f9;
  min-height:100vh;background:var(--bg);color:var(--ink);padding-bottom:110px;box-sizing:border-box;
  font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
}
.st-page *{box-sizing:border-box}
.st-page button{font:inherit;cursor:pointer;border:0;background:none;color:inherit;text-align:left}
.st-container{max-width:760px;margin:0 auto;padding:0 32px}

.st-header{padding:28px 0 20px}
.st-title{margin:0;font-size:30px;font-weight:800;letter-spacing:-.02em}
.st-sub{margin:6px 0 0;font-size:15px;color:var(--ink-2)}

.st-card{background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 1px 2px rgba(15,23,42,.04);padding:8px 24px;margin-bottom:20px}
.st-section{display:flex;align-items:center;gap:10px;margin:0;padding:18px 0 10px;font-size:16px;font-weight:700;color:var(--brand)}

.st-row{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:16px 0;border-top:1px solid var(--line)}
.st-row-text{min-width:0}
.st-row-title{margin:0;font-size:15px;font-weight:600}
.st-row-desc{margin:3px 0 0;font-size:14px;color:var(--ink-2);line-height:1.4}

/* Toggle */
.st-switch{flex:none;width:46px;height:26px;border-radius:999px;background:#cbd5e1;position:relative;transition:background .15s}
.st-switch span{position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(15,23,42,.3);transition:transform .15s}
.st-switch.st-on{background:var(--brand-600)}
.st-switch.st-on span{transform:translateX(20px)}
.st-switch:focus-visible,.st-btn:focus-visible{outline:3px solid var(--brand-100);outline-offset:2px}

/* Buttons */
.st-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:42px;padding:0 18px;border-radius:12px;font-weight:600;font-size:14px;white-space:nowrap;flex:none}
.st-btn:disabled{opacity:.45;cursor:not-allowed!important}
.st-btn-ghost{background:#fff;border:1px solid var(--line)!important;color:var(--ink-2)!important}
.st-btn-ghost:hover:not(:disabled){background:var(--brand-50);color:var(--brand-600)!important}
.st-btn-danger-ghost{background:#fff;border:1px solid #fecaca!important;color:#dc2626!important}
.st-btn-danger-ghost:hover:not(:disabled){background:#fef2f2}
.st-btn-danger{background:#dc2626;color:#fff!important}
.st-btn-danger:hover{background:#b91c1c}

.st-badge{flex:none;padding:5px 12px;border-radius:999px;background:var(--brand-50);color:var(--brand-600);font-size:13px;font-weight:600}

/* Modal */
.st-overlay{position:fixed;inset:0;z-index:100;background:rgba(15,23,42,.45);display:grid;place-items:center;padding:20px}
.st-modal{width:100%;max-width:440px;background:#fff;border-radius:18px;padding:28px;box-shadow:0 24px 64px rgba(15,23,42,.25);font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0f172a}
.st-modal *{box-sizing:border-box}
.st-modal button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}
.st-modal-title{margin:0 0 6px;font-size:20px;font-weight:700}
.st-modal-text{margin:8px 0 0;font-size:15px;color:#475569;line-height:1.5}
.st-modal-actions{display:flex;justify-content:flex-end;gap:12px;margin-top:24px}

/* Toast */
.st-toast{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:120;background:var(--brand);color:#fff;padding:12px 20px;border-radius:12px;font-size:14px;font-weight:600;box-shadow:0 8px 24px rgba(15,23,42,.25)}

@media (max-width:640px){
  .st-container{padding:0 16px}
  .st-card{padding:4px 18px}
  .st-row{flex-wrap:wrap}
  .st-modal{padding:22px}
}
`;
