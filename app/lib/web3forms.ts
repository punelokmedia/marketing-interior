import type { EstimatePayload } from "./estimates";
import { turnstile } from "../components/LeadVerification";

type LeadPayload = {
  name: string;
  email: string;
  phone: string;
  message: string;
  source: string;
  whatsappUpdates?: boolean;
  estimate?: EstimatePayload;
};

export async function submitLeadToWeb3Forms(payload: LeadPayload, form: HTMLFormElement) {
  const token = new FormData(form).get("cf-turnstile-response");
  if (!token) throw new Error("Complete the verification before submitting, or call +91 90677 77030.");
  const widget = form.querySelector<HTMLElement>("[data-turnstile-widget]")?.dataset.turnstileWidget;

  try {
    const response = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, pageUrl: window.location.pathname, token }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
      throw new Error(result?.message || "Unable to submit form right now.");
    }
    return result;
  } finally {
    if (widget && form.isConnected) turnstile()?.reset(widget);
  }
}
