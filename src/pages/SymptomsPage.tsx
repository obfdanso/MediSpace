import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, Printer, Trash2 } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { getSymptoms, addSymptom, deleteSymptom, getHealthProfile, type HealthProfile } from "@/lib/supabase";
import { summarise, type SymptomLog } from "@/lib/symptoms";
import { findEmergency, type Emergency } from "@/lib/emergency";
import EmergencyNotice from "@/src/components/EmergencyNotice";

const card = "bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 sm:p-6 shadow-sm";
const input = "w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition";
const label = "text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2 block";
const heading = "text-base font-semibold text-gray-900 dark:text-white";
const body = "text-sm text-gray-700 dark:text-gray-300";

const day = (iso: string | Date) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const dayAndTime = (iso: string) => `${day(iso)}, ${new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
// What a date and time box expects: this device's clock, without a timezone
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export default function SymptomsPage() {
  const navigate = useNavigate();
  const { isLoggedIn, isLoading, user, profile } = useAuth();
  const [days, setDays] = useState(30);
  const [logs, setLogs] = useState<SymptomLog[] | null>(null);
  const [health, setHealth] = useState<HealthProfile | null>(null);
  const [error, setError] = useState("");
  const [emergency, setEmergency] = useState<Emergency | null>(null);
  const [busy, setBusy] = useState(false);
  const [symptom, setSymptom] = useState("");
  const [severity, setSeverity] = useState(5);
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!isLoading && !isLoggedIn) navigate("/auth");
  }, [isLoggedIn, isLoading]);

  // Both or nothing: a summary with a part missing could mislead a doctor
  const load = async () => {
    if (!user) return;
    try {
      const [found, hp] = await Promise.all([getSymptoms(days), getHealthProfile(user.id)]);
      setLogs(found);
      setHealth(hp);
      setError("");
    } catch {
      setLogs(null);
      setError("We couldn't load your diary. Please reload the page or try again later.");
    }
  };
  useEffect(() => { load(); }, [user?.id, days]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setEmergency(findEmergency(`${symptom}. ${note}`));
    const failed = await addSymptom({
      symptom: symptom.trim(),
      severity,
      note: note.trim() || null,
      happened_at: (when ? new Date(when) : new Date()).toISOString(),
    });
    if (failed) {
      setError("We couldn't save that. Please try again.");
    } else {
      setSymptom("");
      setSeverity(5);
      setWhen("");
      setNote("");
      await load();
    }
    setBusy(false);
  };

  const remove = async (log: SymptomLog) => {
    if (!confirm(`Delete "${log.symptom}" from ${dayAndTime(log.happened_at)}?`)) return;
    setBusy(true);
    if (await deleteSymptom(log.id)) setError("We couldn't delete that. Please try again.");
    else await load();
    setBusy(false);
  };

  const summary = summarise(logs ?? []);
  const listed = (items?: string[] | null) => (items?.length ? items.join(", ") : "Not recorded");
  const facts = [
    ["Name", profile?.full_name?.trim() || "Not recorded"],
    ["Date of birth", health?.date_of_birth ? day(`${health.date_of_birth}T00:00`) : "Not recorded"],
    ["Conditions", listed(health?.existing_conditions)],
    ["Allergies", listed(health?.allergies)],
    ["Medicines", listed(health?.current_medications)],
  ];

  return (
    <div role="main" className="min-h-screen bg-gray-50 dark:bg-gray-950 print:bg-white">
      <div className="print:hidden bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-4 sm:px-8 py-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Symptom diary</h1>
        <Link to="/chat" className="text-sm text-emerald-600 dark:text-emerald-400 hover:underline font-medium">← Back to Chat</Link>
      </div>

      <div className="px-4 sm:px-8 py-6 max-w-3xl mx-auto space-y-6 print:p-0 print:max-w-none">
        <div className="print:hidden space-y-6">
          {emergency && <EmergencyNotice kind={emergency} onDismiss={() => setEmergency(null)} />}
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

          <form onSubmit={add} className={`${card} space-y-4`}>
            <h2 className={heading}>How are you feeling?</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="symptom" className={label}>Symptom</label>
                <input id="symptom" value={symptom} onChange={(e) => setSymptom(e.target.value)} required maxLength={100} list="past-symptoms" placeholder="Headache" className={input} />
                <datalist id="past-symptoms">{summary.map((s) => <option key={s.symptom} value={s.symptom} />)}</datalist>
              </div>
              <div>
                <label htmlFor="when" className={label}>When <span className="font-normal">(leave empty for now)</span></label>
                <input id="when" type="datetime-local" value={when} max={localNow()} onChange={(e) => setWhen(e.target.value)} className={input} />
              </div>
            </div>
            <div>
              <label htmlFor="severity" className={label}>How bad is it? {severity} out of 10</label>
              <input id="severity" type="range" min={1} max={10} value={severity} onChange={(e) => setSeverity(Number(e.target.value))} className="w-full accent-emerald-600" />
              <div className="flex justify-between text-xs text-gray-600 dark:text-gray-400"><span>1, mild</span><span>10, the worst</span></div>
            </div>
            <div>
              <label htmlFor="note" className={label}>Note <span className="font-normal">(optional)</span></label>
              <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder="What you were doing, what helped" className={input} />
            </div>
            <button type="submit" disabled={busy || !symptom.trim()} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-60">
              Save
            </button>
            <p className="text-xs text-gray-600 dark:text-gray-400">Nobody watches this diary. If something is serious or getting worse, see a doctor or call 112.</p>
          </form>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <label htmlFor="days" className={label}>Show the last</label>
              <select id="days" value={days} onChange={(e) => setDays(Number(e.target.value))} className={input}>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
                <option value={90}>90 days</option>
              </select>
            </div>
            <button onClick={() => window.print()} disabled={!logs?.length}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition disabled:opacity-60">
              <Printer size={16} aria-hidden /> Print or save as PDF
            </button>
          </div>
        </div>

        {logs === null ? (
          !error && <Loader2 className="w-6 h-6 animate-spin text-emerald-600" aria-label="Loading your diary" />
        ) : logs.length === 0 ? (
          <p className={body}>Nothing recorded in the last {days} days.</p>
        ) : (
          <section aria-labelledby="summary" className={`${card} space-y-6 print:border-0 print:shadow-none print:p-0`}>
            <div>
              <h2 id="summary" className="text-lg font-semibold text-gray-900 dark:text-white">Summary for your doctor</h2>
              <p className={body}>{day(new Date(Date.now() - days * 86_400_000))} to {day(new Date())}</p>
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
              {facts.map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="font-semibold text-gray-900 dark:text-white">{name}</dt>
                  <dd className="text-gray-700 dark:text-gray-300 min-w-0 break-words">{value}</dd>
                </div>
              ))}
            </dl>
            <p className={`${body} print:hidden`}>
              Something missing or out of date? <Link to="/billing?tab=profile" className="text-emerald-700 dark:text-emerald-400 underline">Update your health profile</Link>
            </p>

            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Symptoms at a glance">
              <table className="w-full text-sm text-left text-gray-700 dark:text-gray-300">
                <thead className="text-gray-900 dark:text-white">
                  <tr className="border-b border-gray-300 dark:border-gray-700">
                    {["Symptom", "Times", "Average", "Worst", "First", "Last"].map((h) => <th key={h} scope="col" className="py-2 pr-4 font-semibold">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {summary.map((s) => (
                    <tr key={s.symptom} className="border-b border-gray-100 dark:border-gray-800">
                      <td className="py-2 pr-4 font-medium text-gray-900 dark:text-white">{s.symptom}</td>
                      <td className="py-2 pr-4">{s.times}</td>
                      <td className="py-2 pr-4">{s.average}/10</td>
                      <td className="py-2 pr-4">{s.worst}/10</td>
                      <td className="py-2 pr-4 whitespace-nowrap">{day(s.first)}</td>
                      <td className="py-2 whitespace-nowrap">{day(s.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className={heading}>Every entry</h3>
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {logs.map((log) => (
                  <li key={log.id} className="flex items-start gap-3 py-2.5 text-sm break-inside-avoid">
                    <div className="flex-1 min-w-0 break-words">
                      <p className="text-gray-900 dark:text-white"><strong className="font-semibold">{log.symptom}</strong>, {log.severity}/10</p>
                      <p className="text-gray-600 dark:text-gray-400">{dayAndTime(log.happened_at)}</p>
                      {log.note && <p className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{log.note}</p>}
                    </div>
                    <button onClick={() => remove(log)} disabled={busy} aria-label={`Delete ${log.symptom}, ${dayAndTime(log.happened_at)}`}
                      className="print:hidden p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800 transition disabled:opacity-60">
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <p className="text-xs text-gray-600 dark:text-gray-400">
              Recorded by the patient on MediSpace. It has not been checked by a health professional and is not a diagnosis.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
