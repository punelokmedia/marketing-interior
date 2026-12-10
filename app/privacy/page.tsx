import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Benz Architecture handles information submitted through its website enquiry forms.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-24 text-slate-800">
      <h1 className="text-4xl font-semibold text-slate-950">Privacy Policy</h1>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Information you send us</h2>
        <p>When you request a quote, estimate or consultation, we collect your name, email address, phone number, and the project details you provide. We also record the form and page used, when the request was made, and your WhatsApp preference.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">How we use your information</h2>
        <p>We use your details to review your request, reply and prepare an estimate or arrange a consultation. If you choose WhatsApp updates, we may use your phone number to provide those updates.</p>
        <p>Supabase stores submissions, and Web3Forms delivers enquiry details to our team by email when notifications are enabled. Cloudflare Turnstile checks for automated submissions. We also use a keyed hash of the connection IP address to limit repeated attempts.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Questions and requests</h2>
        <p>To ask about your information or request a correction or deletion, <Link href="/contact" className="underline">contact Benz Architecture</Link>.</p>
      </section>
    </main>
  );
}
