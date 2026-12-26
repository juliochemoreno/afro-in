import type { APIRoute } from "astro";
import { FIELD_MAX, isValidEmail } from "@/lib/checkoutFields";
import { sendTicketsToBuyer } from "@/lib/ticketEmailSend";

export const prerender = false;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

// "Mis entradas": sends the tickets of a buyer's upcoming events to the email
// they bought with. Anyone can type someone else's email, so the answer is the
// same with or without purchases, and leaves before they are looked up (its
// timing tells nothing either). Limits: lib/ticketEmailClaim.ts.
export const POST: APIRoute = async ({ request, locals, url }) => {
  const env = locals.runtime.env;
  let email: unknown;
  try {
    email = ((await request.json()) as { email?: unknown } | null)?.email;
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  if (typeof email !== "string" || email.length > FIELD_MAX.email || !isValidEmail(email))
    return json({ error: "valid email required" }, 400);
  if (!env.RESEND_API_KEY) {
    console.error("ticket finder: RESEND_API_KEY not configured");
    return json({ error: "Email not configured" }, 503);
  }
  locals.runtime.ctx.waitUntil(sendTicketsToBuyer(env, email.trim(), { origin: url.origin }));
  return json({ ok: true });
};
