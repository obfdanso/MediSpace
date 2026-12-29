import { Check, X, Zap, Shield } from "lucide-react";
import type { Plan } from "@/lib/api";

/** One plan with its price and features; the button or label at the bottom is passed in. */
export default function PlanCard({ plan, isCurrent, children }: { plan: Plan; isCurrent?: boolean; children: React.ReactNode }) {
  const isPremiumPlan = plan.id === "premium";

  return (
    <div
      className={`relative rounded-2xl p-8 flex flex-col ${
        isPremiumPlan
          ? "bg-emerald-600 text-white shadow-xl shadow-emerald-500/20"
          : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-white shadow-sm"
      }`}
    >
      {isCurrent && (
        <div className={`absolute top-4 right-4 text-xs font-bold px-3 py-1 rounded-full ${
          isPremiumPlan ? "bg-white/20 text-white" : "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300"
        }`}>
          Current plan
        </div>
      )}

      <div className="flex items-center gap-3 mb-6">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
          isPremiumPlan ? "bg-white/20" : "bg-emerald-100 dark:bg-emerald-900/40"
        }`}>
          {isPremiumPlan
            ? <Zap size={20} className="text-white" />
            : <Shield size={20} className="text-emerald-600 dark:text-emerald-400" />
          }
        </div>
        <h2 className="text-xl font-bold">{plan.name}</h2>
      </div>

      <div className="mb-6">
        <span className="text-4xl font-bold">
          {plan.price === 0 ? "Free" : `${plan.currency} ${plan.price}`}
        </span>
        {plan.price > 0 && (
          <span className={`text-sm ml-1 ${isPremiumPlan ? "text-emerald-50" : "text-gray-500 dark:text-gray-400"}`}>
            / {plan.interval}
          </span>
        )}
      </div>

      <ul className="space-y-3 flex-1 mb-8">
        {plan.features.map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-sm">
            <Check size={16} className={`mt-0.5 flex-shrink-0 ${isPremiumPlan ? "text-white" : "text-emerald-500"}`} />
            <span className={isPremiumPlan ? "text-emerald-50" : "text-gray-700 dark:text-gray-300"}>{f}</span>
          </li>
        ))}
        {plan.unavailable.map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-sm opacity-50">
            <X size={16} className="mt-0.5 flex-shrink-0" />
            <span>{f}</span>
          </li>
        ))}
      </ul>

      {children}
    </div>
  );
}
