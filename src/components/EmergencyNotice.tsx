import { Phone, X } from "lucide-react";
import type { Emergency } from "@/lib/emergency";

const link = "inline-flex items-center gap-2 rounded-full bg-red-700 hover:bg-red-800 text-white px-4 py-2 text-sm font-semibold transition";

export default function EmergencyNotice({ kind, onDismiss }: { kind: Emergency; onDismiss: () => void }) {
  const crisis = kind === "crisis";
  return (
    <div role="alert" className="mb-2 rounded-xl border-2 border-red-600 bg-red-50 dark:bg-red-950 px-4 py-3 text-sm text-red-900 dark:text-red-100">
      <div className="flex items-start gap-2">
        <p className="flex-1">
          <strong className="block text-base">
            {crisis ? "You don't have to face this alone" : "This could be an emergency"}
          </strong>
          {crisis
            ? "If you might hurt yourself, please call now and stay with someone you trust. The Mental Health Authority line is free and open day and night."
            : "If this is happening now, call 112 or go to the nearest hospital. Don't wait for a reply here."}
        </p>
        <button onClick={onDismiss} aria-label="Dismiss emergency notice" className="p-1 opacity-70 hover:opacity-100">
          <X size={16} />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {crisis && <a href="tel:0800678678" className={link}><Phone size={15} aria-hidden /> Call 0800 678 678</a>}
        <a href="tel:112" className={link}><Phone size={15} aria-hidden /> Call 112</a>
        <span className="text-xs opacity-80">Outside Ghana, call your local emergency number.</span>
      </div>
    </div>
  );
}
