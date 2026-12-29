import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AuroraShaders from "@/components/ui/aurora";

export default function FaqPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-gray-950 relative isolate flex flex-col">
      <div className="fixed inset-0 -z-10">
        <AuroraShaders />
      </div>
      <Navbar />
      <div role="main" className="flex-1 pt-32 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-12 text-center">
            Frequently Asked Questions
          </h1>
          <div className="space-y-6">
            {[
              {
                q: "Is MediSpace a replacement for doctors?",
                a: "No, MediSpace is designed to provide information and guidance, but should not replace professional medical advice.",
              },
              {
                q: "How accurate is the AI?",
                a: "MediSpace uses a general-purpose AI model, so answers can be wrong or out of date. Always check with a health professional before making medical decisions.",
              },
              {
                q: "Where do the sources come from?",
                a: "When a reply uses a page from MedlinePlus, the US National Library of Medicine's health site, it links to it so you can check for yourself. Not every reply has sources, and MedlinePlus doesn't review or endorse MediSpace.",
              },
              {
                q: "Is my data secure?",
                a: "Your data is encrypted in transit, and other users can't see your health profile or chats. Your messages are sent to our AI provider to write each answer, with your health profile only if you agree. See the privacy policy for details.",
              },
            ].map((faq, i) => (
              <div
                key={i}
                className="bg-white/70 dark:bg-gray-900/70 backdrop-blur-sm rounded-xl p-6 border border-gray-200 dark:border-gray-800"
              >
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                  {faq.q}
                </h2>
                <p className="text-gray-600 dark:text-gray-300">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}

