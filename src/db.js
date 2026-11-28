// All reads and writes to the Supabase database.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  document.body.innerHTML =
    '<p style="font:16px system-ui;padding:24px">This app is missing its database settings (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY). Add them in your hosting settings and deploy again.</p>';
  throw new Error("Missing Supabase settings");
}
export const sb = createClient(url, key);

const check = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};

// A daily report row becomes the record shape the report views use
const toRecord = (row) => ({
  ...row.data,
  date: row.report_date,
  status: row.status,
  dispatcher: row.dispatcher_name || row.data.dispatcher || "Dispatcher",
});

export const api = {
  async me() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const p = check(await sb.from("profiles").select("id,email,full_name,role").eq("id", session.user.id).maybeSingle());
    return p || { id: session.user.id, email: session.user.email, full_name: session.user.email, role: "dispatcher" };
  },
  async signIn(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
  },
  async signOut() {
    await sb.auth.signOut();
  },
  async loadAll() {
    const [reports, notes, periods, settings, licence] = await Promise.all([
      sb.from("daily_reports").select("report_date,status,dispatcher_name,data").order("report_date"),
      sb.from("notes").select("key,html"),
      sb.from("period_status").select("key,status"),
      sb.from("app_settings").select("data").eq("id", 1).maybeSingle(),
      sb.from("licence_register").select("data").eq("id", 1).maybeSingle(),
    ]);
    const weekStatus = {}, monthStatus = {};
    for (const r of check(periods)) (r.key.includes("-W") ? weekStatus : monthStatus)[r.key] = r.status;
    return {
      records: check(reports).map(toRecord),
      notes: Object.fromEntries(check(notes).map((n) => [n.key, n.html])),
      weekStatus,
      monthStatus,
      settings: check(settings)?.data || null,
      licence: check(licence)?.data || null,
    };
  },
  async submitReport(record, me, status) {
    const { date, status: _s, ...data } = record;
    const row = check(
      await sb.from("daily_reports").upsert({
        report_date: date,
        status,
        submitted_by: me.id,
        dispatcher_name: me.full_name || me.email,
        data,
        updated_at: new Date().toISOString(),
      }).select("report_date,status,dispatcher_name,data").single()
    );
    return toRecord(row);
  },
  async approveDay(date) {
    const { data: { user } } = await sb.auth.getUser();
    const rows = check(await sb.from("daily_reports")
      .update({ status: "approved", approved_by: user.id, approved_at: new Date().toISOString() })
      .eq("report_date", date).select("report_date"));
    if (!rows.length) throw new Error("Only the Head of Dispatch or an admin can approve reports.");
  },
  async setPeriodStatus(key, status) {
    const { data: { user } } = await sb.auth.getUser();
    check(await sb.from("period_status").upsert({ key, status, updated_by: user.id, updated_at: new Date().toISOString() }));
  },
  async saveNote(key, html) {
    const { data: { user } } = await sb.auth.getUser();
    check(await sb.from("notes").upsert({ key, html, updated_by: user.id, updated_at: new Date().toISOString() }));
  },
  async saveLicence(data) {
    const { data: { user } } = await sb.auth.getUser();
    check(await sb.from("licence_register").upsert({ id: 1, data, updated_by: user.id, updated_at: new Date().toISOString() }));
  },
  async saveSettings(data) {
    const rows = check(await sb.from("app_settings").update({ data }).eq("id", 1).select("id"));
    if (!rows.length) throw new Error("Only an admin can change settings.");
  },
  async people() {
    return check(await sb.from("profiles").select("id,email,full_name,role").order("full_name"));
  },
  async setRole(id, role) {
    const rows = check(await sb.from("profiles").update({ role }).eq("id", id).select("id"));
    if (!rows.length) throw new Error("Only an admin can change roles.");
  },
};
