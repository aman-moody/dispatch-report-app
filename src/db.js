// Offline storage: everything is kept on this device (browser storage).
// Reports travel between people as exported Word files, which carry the
// report's figures inside them so another copy of the app can import them.
const STORE = "dispatch-report-app-offline-v1";

// Some places (app previews, private windows, some file viewers) block browser
// storage. Then the app keeps reports in memory for this visit only and says so.
let memory = null;
export const storageOK = (() => { try { const k = STORE + "-test"; localStorage.setItem(k, "1"); localStorage.removeItem(k); return true; } catch (e) { return false; } })();
function read() {
  if (!storageOK) return memory ? JSON.parse(memory) : {};
  try { return JSON.parse(localStorage.getItem(STORE) || "null") || {}; } catch (e) { return {}; }
}
function write(db) {
  if (!storageOK) { memory = JSON.stringify(db); return; }
  try { localStorage.setItem(STORE, JSON.stringify(db)); }
  catch (e) { throw new Error("This device's storage is full. Save a backup, then delete old reports."); }
}
function update(fn) { const db = read(); fn(db); write(db); }

export const api = {
  async me() {
    const db = read();
    return { id: "local", full_name: db.myName || "", email: "", role: "admin" };
  },
  async setMyName(name) { update((db) => { db.myName = name; }); },
  async loadAll() {
    const db = read();
    const p = db.periods || {}, weekStatus = {}, monthStatus = {};
    for (const k in p) (k.includes("-W") ? weekStatus : monthStatus)[k] = p[k];
    return {
      records: Object.values(db.reports || {}).sort((a, b) => (a.date < b.date ? -1 : 1)),
      notes: db.notes || {},
      weekStatus, monthStatus,
      settings: db.settings || null,
      licence: db.licence || null,
    };
  },
  async submitReport(record, me, status) {
    const saved = { ...record, status, dispatcher: record.dispatcher || me.full_name || "Dispatcher" };
    update((db) => { db.reports = db.reports || {}; db.reports[saved.date] = saved; });
    return saved;
  },
  async importReports(list) {
    let added = 0, replaced = 0;
    update((db) => {
      db.reports = db.reports || {};
      for (const r of list) {
        if (db.reports[r.date]) replaced++; else added++;
        db.reports[r.date] = { ...r, status: r.status === "approved" ? "approved" : "submitted" };
      }
    });
    return { added, replaced };
  },
  async deleteReport(date) { update((db) => { delete (db.reports || {})[date]; }); },
  async approveDay(date) { update((db) => { if (db.reports && db.reports[date]) db.reports[date].status = "approved"; }); },
  async setPeriodStatus(key, status) { update((db) => { db.periods = db.periods || {}; db.periods[key] = status; }); },
  async saveNote(key, html) { update((db) => { db.notes = db.notes || {}; db.notes[key] = html; }); },
  async saveLicence(data) { update((db) => { db.licence = data; }); },
  async saveSettings(data) { update((db) => { db.settings = data; }); },
  backup() { return JSON.stringify({ app: "dispatch-report-app", version: 1, saved: new Date().toISOString(), data: read() }, null, 1); },
  restore(text) {
    const j = JSON.parse(text);
    if (!j || j.app !== "dispatch-report-app" || !j.data) throw new Error("This is not a Dispatch Reports backup file.");
    write(j.data);
  },
  clearAll() { memory = null; try { localStorage.removeItem(STORE); } catch (e) {} },
};
