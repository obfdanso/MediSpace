import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AuroraShaders from "@/components/ui/aurora";
import PlanCard from "@/src/components/PlanCard";
import { getPlans, type Plan } from "@/lib/api";

const button = "w-full py-3 rounded-xl text-center text-sm font-semibold transition";

export default function PricingPage() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { getPlans().then(setPlans).catch(() => setFailed(true)); }, []);

  return (
    <div className="min-h-screen bg-white dark:bg-gray-950 relative isolate flex flex-col">
      <div className="fixed inset-0 -z-10">
        <AuroraShaders />
      </div>
      <Navbar />
      <div role="main" className="flex-1 pt-32 pb-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-4 text-center">Pricing</h1>
          <p className="text-lg text-gray-600 dark:text-gray-400 text-center max-w-2xl mx-auto mb-12">
            Start free. Pay only if you need more messages.
          </p>
          {failed ? (
            <p role="alert" className="text-center text-red-600 dark:text-red-400">We couldn't load the prices. Please reload the page.</p>
          ) : !plans ? (
            <Loader2 className="w-6 h-6 mx-auto animate-spin text-emerald-600" aria-label="Loading prices" />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {plans.map((plan) => (
                <PlanCard key={plan.id} plan={plan}>
                  {plan.id === "premium"
                    ? <Link to="/billing" className={`${button} bg-white text-emerald-600 hover:bg-emerald-50`}>Get Premium</Link>
                    : <Link to="/chat" className={`${button} bg-emerald-600 text-white hover:bg-emerald-700`}>Start free</Link>}
                </PlanCard>
              ))}
            </div>
          )}
          <p className="text-center text-sm text-gray-600 dark:text-gray-400 mt-8">
            Pay once with card or Mobile Money through Paystack. Premium does not renew on its own. See the{" "}
            <Link to="/refunds" className="text-emerald-600 dark:text-emerald-400 underline">refund policy</Link>.
          </p>
        </div>
      </div>
      <Footer />
    </div>
  );
}
