import { Link } from "react-router-dom";

/** Optional agreement to use the health profile in AI answers. Never ticked in advance. */
export default function HealthConsent({ checked, onChange }: { checked: boolean; onChange: (agreed: boolean) => void }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-5 py-4 text-sm">
      <label className="flex items-start gap-3 text-gray-800 dark:text-gray-200 cursor-pointer">
        <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 flex-shrink-0 accent-emerald-600" />
        <span>
          <strong className="font-semibold">Use my health profile in answers.</strong> I agree to it being sent with my
          messages to Groq, the company outside Ghana that runs MediSpace's AI.
        </span>
      </label>
      <p className="mt-2 pl-8 text-xs text-gray-500 dark:text-gray-400">
        Optional. Without it your details are saved but not used in answers. You can change this in Settings at any time.{" "}
        <Link to="/privacy" target="_blank" className="text-emerald-600 dark:text-emerald-400 underline">Privacy policy</Link>
      </p>
    </div>
  );
}
