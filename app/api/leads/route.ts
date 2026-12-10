import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { after } from "next/server";
import { estimates, formatEstimateMessage } from "../../lib/estimates";

const maxBodyBytes = 64_000;
class BodyTooLarge extends Error {}

async function readLeadBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > maxBodyBytes) throw new BodyTooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let raw = "";
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBodyBytes) throw new BodyTooLarge();
      raw += decoder.decode(value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode());
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function getSupabaseConfig() {
  const rawUrl = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();

  if (!rawUrl || !key || key.startsWith("sb_publishable_")) return null;

  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".supabase.co")) return null;
    return { url: url.origin, key };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const requestUrl = new URL(request.url);
  const host = request.headers.get("host");
  const forwardedProtocol = process.env.VERCEL === "1" ? request.headers.get("x-forwarded-proto") : null;
  const protocol = forwardedProtocol === "https" ? "https:" : requestUrl.protocol;
  let publicUrl = requestUrl;
  try {
    if (host) publicUrl = new URL(`${protocol}//${host}`);
  } catch {
    return Response.json({ message: "Request not allowed." }, { status: 403 });
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== publicUrl.origin) {
    return Response.json({ message: "Request not allowed." }, { status: 403 });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return Response.json({ message: "Expected JSON form data." }, { status: 415 });
  }
  let parsed;
  try {
    parsed = await readLeadBody(request);
  } catch (error) {
    if (error instanceof BodyTooLarge) return Response.json({ message: "Message is too long." }, { status: 413 });
    return Response.json({ message: "Invalid form data." }, { status: 400 });
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return Response.json({ message: "Invalid form data." }, { status: 400 });
  }
  const body = parsed as Record<string, unknown>;
  const field = (key: string) => typeof body[key] === "string" ? body[key].trim() : "";
  const name = field("name");
  const email = field("email");
  const phone = field("phone");
  let message = field("message");
  const source = field("source");
  const submittedPath = field("pageUrl").split(/[?#]/, 1)[0];
  const pageUrl = /^\/(?![\/\\])[^\\\s]*$/.test(submittedPath) ? submittedPath : "";
  const estimateSources = Object.values(estimates).map((config) => `${config.title} Estimate`);
  if (estimateSources.includes(source)) {
    const estimateMessage = formatEstimateMessage(body.estimate, source);
    if (!estimateMessage) return Response.json({ message: "Please complete all estimate fields with valid selections." }, { status: 400 });
    message = estimateMessage;
  }
  if (!name || name.length > 150 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^[+\d\s()-]{10,25}$/.test(phone) || phone.replace(/\D/g, "").length < 10 ||
      message.length > 8000 || pageUrl.length > 2000 ||
      !["Homepage Quote Form", "Get Free Quote Popup", "Contact Page", ...estimateSources].includes(source) ||
      (body.whatsappUpdates !== undefined && typeof body.whatsappUpdates !== "boolean")) {
    return Response.json({ message: "Please enter a valid name, email and phone number. Keep your message under 8,000 characters." }, { status: 400 });
  }
  const token = field("token");
  if (!token || token.length > 2048) {
    return Response.json({ message: "Complete the verification before submitting." }, { status: 400 });
  }
  const config = getSupabaseConfig();
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!config || !turnstileSecret) {
    return Response.json({ message: "Form submissions are temporarily unavailable. Please contact us by phone." }, { status: 503 });
  }
  try {
    const trustedHeader = process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : process.env.LEAD_TRUSTED_IP_HEADER;
    const ip = trustedHeader ? request.headers.get(trustedHeader)?.trim() ?? "" : "";
    const client = isIP(ip) ? ip.toLowerCase() : "unknown";
    const rateKey = createHmac("sha256", config.key).update(client).digest("hex");
    const limit = await fetch(`${config.url}/rest/v1/rpc/allow_lead_attempt`, {
      method: "POST",
      headers: { apikey: config.key, "Content-Type": "application/json" },
      body: JSON.stringify({ client_key: rateKey }),
      signal: AbortSignal.timeout(5000),
    });
    if (!limit.ok) throw new Error("Lead rate limiter unavailable");
    const allowed: unknown = await limit.json();
    if (allowed === false) {
      return Response.json({ message: "Too many attempts. Please try again in 10 minutes." }, {
        status: 429,
        headers: { "Retry-After": "600" },
      });
    }
    if (allowed !== true) throw new Error("Invalid rate limiter response");

    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: turnstileSecret, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    if (!verification.ok) throw new Error("Lead verification service unavailable");
    const result = await verification.json();
    const valid = result.success === true && result.action === "lead" && result.hostname === publicUrl.hostname;
    const localTest = process.env.NODE_ENV === "development" && publicUrl.hostname === "localhost" &&
      result.success === true && result.hostname === "example.com";
    if (!valid && !localTest) {
      return Response.json({ message: "Verification failed. Please try again." }, { status: 403 });
    }
  } catch {
    console.error("Lead abuse protection unavailable");
    return Response.json({ message: "Form submissions are temporarily unavailable. Please contact us by phone." }, { status: 503 });
  }

  try {
    const response = await fetch(`${config.url}/rest/v1/leads?select=id`, {
      method: "POST",
      headers: {
        apikey: config.key,
        "Content-Type": "application/json",
        "Content-Profile": "public",
        "Accept-Profile": "public",
        Prefer: "return=representation",
      },
      body: JSON.stringify({ name, email, phone, message, source, page_url: pageUrl, whatsapp_updates: body.whatsappUpdates === true }),
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (!response.ok) {
      console.error("Supabase lead insert failed", { status: response.status });
      return Response.json({ message: "Unable to save your details. Please try again." }, { status: 502 });
    }
    const saved = await response.json();
    if (!Array.isArray(saved) || saved.length !== 1 || typeof saved[0]?.id !== "string") {
      console.error("Supabase did not return a saved lead ID");
      return Response.json({ message: "We could not confirm your submission. Please contact us by phone." }, { status: 502 });
    }
  } catch (error) {
    console.error("Supabase lead request failed", error instanceof Error ? error.message : error);
    return Response.json({ message: "Unable to save your details. Please try again." }, { status: 502 });
  }
  // Email is best effort after storage; an email failure must not ask the visitor to resubmit a saved lead.
  after(async () => {
    const accessKey = process.env.WEB3FORMS_ACCESS_KEY?.trim();
    if (!accessKey) {
      console.error("Lead email notifications are missing configuration");
      return;
    }
    try {
      const response = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access_key: accessKey, subject: `New Lead from ${source}`, from_name: "Benz Architecture Website", name, email, phone, message, source, page_url: pageUrl, whatsapp_updates: body.whatsappUpdates ? "Yes" : "No" }),
        signal: AbortSignal.timeout(10000),
      });
      const result = await response.json();
      if (!response.ok || !result.success) console.error("Lead email notification failed");
    } catch {
      console.error("Lead email notification failed");
    }
  });
  return Response.json({ success: true });
}
