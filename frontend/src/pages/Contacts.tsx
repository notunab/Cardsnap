import { useMemo, useState } from "react";
import { Check, Mail, Pencil, Phone, Search, Trash2, Users, X } from "lucide-react";
import { actions, useCardSnap } from "./Home";
import type { Contact } from "./Home";
import { saveToPhone } from "../services/vcard";

/* ---------- Page ---------- */
export default function Contacts() {
  const { contacts } = useCardSnap();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Contact | null>(null);
  const [deleting, setDeleting] = useState<Contact | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) =>
      [c.name, c.designation, c.company, c.phone, c.email, c.address].join(" ").toLowerCase().includes(q)
    );
  }, [contacts, query]);

  return (
    <div className="ct-page">
      <style>{styles}</style>

      <div className="ct-container">
        <header className="ct-header">
          <div>
            <h1 className="ct-title">Contacts</h1>
            <p className="ct-sub">
              {contacts.length === 0
                ? "Nothing saved yet"
                : `${contacts.length} saved contact${contacts.length === 1 ? "" : "s"}`}
            </p>
          </div>
        </header>

        {contacts.length > 0 && (
          <label className="ct-search">
            <Search size={18} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, company, phone or email"
            />
            {query && (
              <button className="ct-clear" onClick={() => setQuery("")} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
          </label>
        )}

        {contacts.length === 0 ? (
          <div className="ct-card ct-empty">
            <span className="ct-empty-icon">
              <Users size={28} />
            </span>
            <p className="ct-empty-title">No contacts yet</p>
            <p className="ct-empty-text">Scan a visiting card from the Home tab and it will show up here.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="ct-card ct-empty">
            <span className="ct-empty-icon">
              <Search size={28} />
            </span>
            <p className="ct-empty-title">No matches</p>
            <p className="ct-empty-text">Nothing matches “{query}”. Try a different word.</p>
          </div>
        ) : (
          <ul className="ct-list">
            {filtered.map((c) => (
              <li key={c.id} className="ct-card ct-item" style={{ flexWrap: "wrap", alignContent: "space-between" }}>
                {c.photo ? (
                  <button
                    type="button"
                    onClick={() => setPreview(c.photo)}
                    aria-label={`View card photo of ${c.name}`}
                    style={{ padding: 0, border: 0, background: "none", cursor: "zoom-in", flex: "none" }}
                  >
                    <img
                      src={c.photo}
                      alt=""
                      style={{ width: 80, height: 52, objectFit: "cover", borderRadius: 8, display: "block" }}
                    />
                  </button>
                ) : (
                  <span className="ct-avatar">{initials(c.name)}</span>
                )}

                <div className="ct-info">
                  <p className="ct-name">{c.name}</p>
                  {(c.designation || c.company) && (
                    <p className="ct-role">{[c.designation, c.company].filter(Boolean).join(" · ")}</p>
                  )}
                  <div className="ct-meta">
                    {c.phone && (
                      <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>
                        <Phone size={14} /> {c.phone}
                      </a>
                    )}
                    {c.email && (
                      <a href={`mailto:${c.email}`}>
                        <Mail size={14} /> {c.email}
                      </a>
                    )}
                    {c.address && <span className="ct-address">{c.address}</span>}
                  </div>
                </div>

                <div className="ct-actions">
                  <button className="ct-icon" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                    <Pencil size={17} />
                  </button>
                  <button
                    className="ct-icon ct-icon-danger"
                    onClick={() => setDeleting(c)}
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>

                <button
                  onClick={() => saveToPhone(c)}
                  style={{ width: "100%", padding: "10px", borderRadius: 10, background: "#064e3b", color: "#fff", fontWeight: 600, textAlign: "center" }}
                >
                  Save to phone
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing && (
        <EditDialog contact={editing} onClose={() => setEditing(null)} onPreview={setPreview} />
      )}

      {deleting && (
        <Modal onClose={() => setDeleting(null)}>
          <h2 className="ct-modal-title">Delete this contact?</h2>
          <p className="ct-modal-text">
            <strong>{deleting.name}</strong> will be removed from your contacts. This can't be undone.
          </p>
          <div className="ct-modal-actions">
            <button className="ct-btn ct-btn-ghost" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button
              className="ct-btn ct-btn-danger"
              onClick={async () => {
                try {
                  await actions.deleteContact(deleting.id);
                  setDeleting(null);
                } catch (error) {
                  console.error("Failed to delete contact:", error);
                  alert("Could not delete contact. Please try again.");
                }
              }}
            >
              <Trash2 size={16} /> Delete
            </button>
          </div>
        </Modal>
      )}

      {preview && (
        <div className="ct-lightbox" onClick={() => setPreview(null)}>
          <button className="ct-lightbox-close" aria-label="Close photo" onClick={() => setPreview(null)}>
            <X size={20} />
          </button>
          <img src={preview} alt="Visiting card" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}

/* ---------- Edit dialog ---------- */
function EditDialog({
  contact,
  onClose,
  onPreview,
}: {
  contact: Contact;
  onClose: () => void;
  onPreview: (url: string) => void;
}) {
  const [form, setForm] = useState({
    name: contact.name,
    designation: contact.designation ?? "",
    company: contact.company ?? "",
    phone: contact.phone ?? "",
    email: contact.email ?? "",
    address: contact.address ?? "",
  });
  const [touched, setTouched] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setTouched(true);
    if (!form.name.trim()) return;

    try {
      await actions.updateContact(contact.id, {
        name: form.name.trim(),
        designation: form.designation.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        // Send the existing photo back so an update never wipes it
        photo: contact.photo,
      });

      onClose();
    } catch (error) {
      console.error("Failed to update contact:", error);
      alert("Could not update contact. Please try again.");
    }
  };

  return (
    <Modal onClose={onClose}>
      <h2 className="ct-modal-title">Edit contact</h2>

      {contact.photo && (
        <button type="button" className="ct-edit-photo" onClick={() => onPreview(contact.photo)}>
          <img src={contact.photo} alt="Visiting card" />
          <span>Tap to enlarge</span>
        </button>
      )}

      <div className="ct-form">
        <label className={`ct-field ${touched && !form.name.trim() ? "ct-invalid" : ""}`}>
          <span>
            Name <b>*</b>
          </span>
          <input value={form.name} onChange={set("name")} autoFocus />
          {touched && !form.name.trim() && <em>Name is required</em>}
        </label>
        <label className="ct-field">
          <span>Designation</span>
          <input value={form.designation} onChange={set("designation")} />
        </label>
        <label className="ct-field">
          <span>Company</span>
          <input value={form.company} onChange={set("company")} />
        </label>
        <div className="ct-row">
          <label className="ct-field">
            <span>Phone</span>
            <input value={form.phone} onChange={set("phone")} inputMode="tel" />
          </label>
          <label className="ct-field">
            <span>Email</span>
            <input value={form.email} onChange={set("email")} inputMode="email" />
          </label>
        </div>
        <label className="ct-field">
          <span>Address</span>
          <input value={form.address} onChange={set("address")} />
        </label>
      </div>

      <div className="ct-modal-actions">
        <button className="ct-btn ct-btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="ct-btn ct-btn-primary" onClick={save}>
          <Check size={16} /> Save changes
        </button>
      </div>
    </Modal>
  );
}

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="ct-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ct-modal" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

function initials(name: string) {
  const parts = name.replace(/^(dr|mr|mrs|ms)\.?\s+/i, "").trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/* ---------- Styles (self-contained) ---------- */
const styles = `
.ct-page{
  --brand:#064e3b; --brand-600:#047857; --brand-50:#ecfdf5; --brand-100:#d1fae5;
  --ink:#0f172a; --ink-2:#475569; --ink-3:#94a3b8; --line:#e5e7eb; --bg:#f6f7f9;
  min-height:100vh;background:var(--bg);color:var(--ink);padding-bottom:110px;box-sizing:border-box;
  font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
}
.ct-page *{box-sizing:border-box}
.ct-page button{font:inherit;cursor:pointer;border:0;background:none;color:inherit;text-align:left}
.ct-container{max-width:1120px;margin:0 auto;padding:0 32px}

.ct-header{padding:28px 0 20px}
.ct-title{margin:0;font-size:30px;font-weight:800;letter-spacing:-.02em}
.ct-sub{margin:6px 0 0;font-size:15px;color:var(--ink-2)}

.ct-card{background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 1px 2px rgba(15,23,42,.04)}

/* Search */
.ct-search{display:flex;align-items:center;gap:12px;height:50px;padding:0 16px;margin-bottom:24px;background:#fff;border:1px solid var(--line);border-radius:14px;color:var(--ink-3);transition:border-color .15s,box-shadow .15s}
.ct-search:focus-within{border-color:var(--brand-600);box-shadow:0 0 0 3px var(--brand-100)}
.ct-search input{flex:1;height:100%;border:0;outline:0;background:none;font:inherit;font-size:15px;color:var(--ink)}
.ct-clear{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;color:var(--ink-2)!important}
.ct-clear:hover{background:#f1f5f9}

/* List */
.ct-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,1fr);gap:20px}
.ct-item{display:flex;align-items:flex-start;gap:16px;padding:20px 22px;transition:box-shadow .15s,border-color .15s}
.ct-item:hover{box-shadow:0 8px 24px rgba(15,23,42,.07);border-color:var(--brand-100)}
.ct-avatar{flex:none;width:48px;height:48px;border-radius:50%;background:var(--brand-50);color:var(--brand-600);display:grid;place-items:center;font-weight:700;font-size:15px}
.ct-info{flex:1;min-width:0}
.ct-name{margin:0;font-size:16px;font-weight:700}
.ct-role{margin:3px 0 0;font-size:14px;color:var(--ink-2)}
.ct-meta{display:flex;flex-direction:column;gap:6px;margin-top:12px}
.ct-meta a{display:inline-flex;align-items:center;gap:8px;font-size:14px;color:var(--ink-2);text-decoration:none;overflow-wrap:anywhere}
.ct-meta a:hover{color:var(--brand-600)}
.ct-address{font-size:13px;color:var(--ink-2);line-height:1.45;overflow-wrap:anywhere}
.ct-actions{display:flex;gap:4px;flex:none}
.ct-icon{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;color:var(--ink-2)!important}
.ct-icon:hover{background:var(--brand-50);color:var(--brand-600)!important}
.ct-icon-danger:hover{background:#fef2f2;color:#dc2626!important}

/* Empty */
.ct-empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:56px 24px}
.ct-empty-icon{width:60px;height:60px;border-radius:50%;background:#f1f5f9;color:var(--ink-3);display:grid;place-items:center;margin-bottom:16px}
.ct-empty-title{margin:0;font-size:17px;font-weight:600}
.ct-empty-text{margin:6px 0 0;font-size:14px;color:var(--ink-2);max-width:340px}

/* Modal */
.ct-overlay{position:fixed;inset:0;z-index:100;background:rgba(15,23,42,.45);display:grid;place-items:center;padding:20px}
.ct-modal{width:100%;max-width:480px;max-height:90vh;overflow:auto;background:#fff;border-radius:18px;padding:28px;box-shadow:0 24px 64px rgba(15,23,42,.25);font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink,#0f172a)}
.ct-modal *{box-sizing:border-box}
.ct-modal button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}
/* Keep important modal buttons visible without hovering */
.ct-modal button.ct-btn-primary {
  background: #064e3b;
  color: #ffffff !important;
}

.ct-modal button.ct-btn-primary:hover {
  background: #047857;
}

.ct-modal button.ct-btn-danger {
  background: #dc2626;
  color: #ffffff !important;
}

.ct-modal button.ct-btn-danger:hover {
  background: #b91c1c;
}
.ct-modal-title{margin:0 0 6px;font-size:20px;font-weight:700}
.ct-modal-text{margin:8px 0 0;font-size:15px;color:#475569;line-height:1.5}
.ct-form{display:flex;flex-direction:column;gap:16px;margin-top:18px}
.ct-row{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.ct-field{display:flex;flex-direction:column;gap:7px}
.ct-field span{font-size:13px;font-weight:600;color:#475569}
.ct-field b{color:#dc2626}
.ct-field em{font-style:normal;font-size:12px;color:#dc2626}
.ct-field input{width:100%;height:44px;padding:0 14px;border:1px solid #e5e7eb;border-radius:10px;font:inherit;font-size:15px;outline:0;transition:border-color .15s,box-shadow .15s}
.ct-field input:focus{border-color:#047857;box-shadow:0 0 0 3px #d1fae5}
.ct-invalid input{border-color:#dc2626}
.ct-modal-actions{display:flex;justify-content:flex-end;gap:12px;margin-top:24px}
.ct-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:44px;padding:0 20px;border-radius:12px;font-weight:600;font-size:15px}
.ct-btn-primary{background:#064e3b;color:#fff!important}
.ct-btn-primary:hover{background:#047857}
.ct-btn-danger{background:#dc2626;color:#fff!important}
.ct-btn-danger:hover{background:#b91c1c}
.ct-btn-ghost{background:#fff;border:1px solid #e5e7eb!important;color:#475569!important}
.ct-btn-ghost:hover{background:#f8fafc}

/* Card photo inside the edit form */
.ct-modal button.ct-edit-photo{display:block;width:100%;margin-top:14px;padding:0;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;background:#f8fafc;cursor:zoom-in;text-align:center}
.ct-edit-photo img{display:block;width:100%;max-height:180px;object-fit:contain}
.ct-edit-photo span{display:block;padding:6px;font-size:12px;color:#475569}

/* Enlarged photo preview */
.ct-lightbox{position:fixed;inset:0;z-index:200;background:rgba(15,23,42,.75);display:grid;place-items:center;padding:20px;cursor:zoom-out}
.ct-lightbox img{max-width:min(90vw,720px);max-height:80vh;object-fit:contain;background:#fff;border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.4);cursor:default}
.ct-page button.ct-lightbox-close{position:absolute;top:16px;right:16px;width:40px;height:40px;border-radius:50%;background:#fff;color:#0f172a;display:grid;place-items:center}

@media (max-width:900px){
  .ct-container{padding:0 20px}
  .ct-list{grid-template-columns:1fr;gap:14px}
}
@media (max-width:520px){
  .ct-row{grid-template-columns:1fr}
  .ct-modal{padding:22px}
}
`;