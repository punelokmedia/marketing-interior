"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type Turnstile = {
  render: (element: HTMLElement, options: { sitekey: string; action: string; size: "flexible" | "compact" }) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

export function turnstile() {
  return (window as Window & { turnstile?: Turnstile }).turnstile;
}

const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

export default function LeadVerification() {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = container.current;
    const api = turnstile();
    if (!ready || !sitekey || !element || !api) return;
    const widget = api.render(element, {
      sitekey,
      action: "lead",
      size: element.clientWidth >= 300 ? "flexible" : "compact",
    });
    element.dataset.turnstileWidget = widget;
    return () => {
      api.remove(widget);
      delete element.dataset.turnstileWidget;
    };
  }, [ready]);

  if (!sitekey) return <p className="my-3 text-sm">Online enquiries are temporarily unavailable. Please call +91 90677 77030.</p>;

  return (
    <div className="my-3">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
        onLoad={() => setReady(true)}
      />
      <div ref={container} />
    </div>
  );
}
