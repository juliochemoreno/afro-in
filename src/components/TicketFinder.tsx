"use client";

import * as React from "react";
import { Mail } from "lucide-react";
import { FIELD_MAX, isValidEmail } from "@/lib/checkoutFields";
import { CONTACT_EMAIL, WHATSAPP_URL } from "@/lib/contact";

interface Props {
  /** Localized tickets base path, e.g. /entradas. */
  ticketsPath: string;
  t: Record<string, string>;
}

/**
 * "Mis entradas": the buyer types the email they bought with and the tickets go
 * to that address. It never says whether there were any, because anyone can
 * type someone else's email (api/tickets/find).
 */
export default function TicketFinder({ ticketsPath, t }: Props) {
  const [email, setEmail] = React.useState("");
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [processing, setProcessing] = React.useState(false);
  const [error, setError] = React.useState<"email" | "request" | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const sentRef = React.useRef<HTMLHeadingElement>(null);

  // A tab that paid and did not come back through Bold's button still remembers
  // its order: open its tickets, or say that the bank is still confirming the
  // payment. A checkout left unpaid shows only the search.
  React.useEffect(() => {
    let orderId: string | null = null;
    try {
      orderId = sessionStorage.getItem("tix_order_id");
    } catch {
      /* storage blocked */
    }
    if (!orderId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/tickets/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId }),
        });
        const data = (await res.json()) as any;
        if (cancelled) return;
        if (data.status === "pending")
          setProcessing(/^(PROCESSING|PENDING)$/i.test(data.providerStatus ?? ""));
        if (data.status !== "completed" || !data.order?.access_token) return;
        sessionStorage.removeItem("tix_order_id");
        window.location.replace(`${ticketsPath}/${data.order.access_token}`);
      } catch {
        /* the search is still there */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ticketsPath]);

  // The answer replaces the form: the focus moves to it.
  React.useEffect(() => {
    if (sentTo) sentRef.current?.focus();
  }, [sentTo]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!isValidEmail(address)) {
      setError("email");
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setSending(true);
    const ok = await fetch("/api/tickets/find", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: address }),
    }).then(
      (res) => res.ok,
      () => false
    );
    setSending(false);
    if (ok) setSentTo(address);
    else setError("request");
  };

  // Keeps what was typed: often it only needs a letter fixed.
  const again = () => {
    setSentTo(null);
    requestAnimationFrame(() => inputRef.current?.select());
  };

  const help = (
    <p className="tix-find-help">
      {t["tix.find.help"]}{" "}
      <a href={WHATSAPP_URL} target="_blank" rel="noopener">
        {t["tix.receipt.contact.whatsapp"]}
      </a>{" "}
      {t["tix.receipt.contact.email"]} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
    </p>
  );

  if (sentTo) {
    const [before, after] = t["tix.find.sent.text"].split("{email}");
    return (
      <div className="receipt tix-find">
        <div className="receipt-head">
          <span className="receipt-icon pending" aria-hidden="true">
            <Mail size={20} />
          </span>
          <h2 ref={sentRef} tabIndex={-1}>
            {t["tix.find.sent.title"]}
          </h2>
        </div>
        <p className="receipt-text">
          {before}
          <strong>{sentTo}</strong>
          {after}
        </p>
        <p className="receipt-text">{t["tix.find.sent.retry"]}</p>
        <button type="button" className="tix-continue" onClick={again}>
          {t["tix.find.again"]}
        </button>
        {help}
      </div>
    );
  }

  return (
    <form className="receipt tix-find" onSubmit={submit} noValidate>
      {processing && (
        <p className="tix-find-pending" role="status">
          <strong>{t["tix.receipt.pending.title"]}.</strong> {t["tix.receipt.pending.text"]}
        </p>
      )}
      <p className="receipt-text">{t["tix.find.lead"]}</p>
      <div className={error === "email" ? "ck-field is-invalid" : "ck-field"}>
        <label htmlFor="tix-find-email">{t["tix.form.email"]}</label>
        <span className="tix-input-icon">
          <Mail aria-hidden="true" size={18} />
          {/* No `name`: sent before the page is ready, the form would put the
              address in the URL. */}
          <input
            id="tix-find-email"
            ref={inputRef}
            type="email"
            autoComplete="email"
            maxLength={FIELD_MAX.email}
            placeholder={t["tix.form.email.ph"]}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
            aria-invalid={error === "email" || undefined}
            aria-describedby={error === "email" ? "tix-find-email-error" : undefined}
          />
        </span>
        {error === "email" && (
          <p className="ck-field-error" id="tix-find-email-error">
            {t["tix.form.err.email"]}
          </p>
        )}
      </div>
      {error === "request" && (
        <p className="ck-error" role="alert">
          {t["tix.find.err"]}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={sending}>
        {sending ? t["tix.find.sending"] : t["tix.find.submit"]}
      </button>
      {help}
    </form>
  );
}
