import type { SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";

type EmailEvent = {
  id: string;
  user_id: string;
  quantity: number;
  total_price: number | string;
  ticket_code: string | null;
  status: string;
  event: {
    title: string;
    starts_at: string;
    venue_name: string | null;
    city: string | null;
    currency: string;
  } | null;
};

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function money(value: number, currency: string): string {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: currency.toUpperCase(),
    maximumFractionDigits: 2,
  }).format(value);
}

function date(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Date to be confirmed";
  return new Intl.DateTimeFormat("en-MY", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(parsed);
}

export async function sendBookingEmail(
  admin: SupabaseClient,
  bookingId: string,
  emailType: "ticket_confirmed" | "refund_confirmed" | "event_cancelled",
  referenceId = "",
): Promise<{ sent: boolean; skipped?: boolean }> {
  const apiKey = Deno.env.get("RESEND_API_KEY") ?? "";
  const from = Deno.env.get("RESEND_FROM_EMAIL") ?? "";

  const { data: bookingData, error: bookingError } = await admin
    .from("bookings")
    .select(`
      id, user_id, quantity, total_price, ticket_code, status,
      event:events!bookings_event_id_fkey (title, starts_at, venue_name, city, currency)
    `)
    .eq("id", bookingId)
    .maybeSingle();
  if (bookingError) throw bookingError;
  if (!bookingData) return { sent: false, skipped: true };

  const booking = bookingData as unknown as EmailEvent;
  const { data: authUser, error: userError } = await admin.auth.admin.getUserById(booking.user_id);
  if (userError) throw userError;
  const recipient = authUser.user?.email;
  if (!recipient) return { sent: false, skipped: true };
  if (emailType === "ticket_confirmed" && booking.status !== "confirmed") {
    return { sent: false, skipped: true };
  }
  if (emailType === "event_cancelled" && booking.status !== "cancelled") {
    return { sent: false, skipped: true };
  }

  const key = `${bookingId}:${emailType}:${referenceId || "primary"}`;
  const { error: insertError } = await admin.from("transactional_email_log").insert({
    idempotency_key: key,
    booking_id: bookingId,
    email_type: emailType,
    recipient,
    reference_id: referenceId || null,
    status: "pending",
  });
  if (insertError && insertError.code !== "23505") throw insertError;

  if (!apiKey || !from) {
    const missing = [!apiKey ? "RESEND_API_KEY" : "", !from ? "RESEND_FROM_EMAIL" : ""].filter(Boolean).join(" and ");
    const { error: queueError } = await admin.from("transactional_email_log")
      .update({
        status: "failed",
        error_message: `Email delivery is waiting for ${missing}.`,
        updated_at: new Date().toISOString(),
      })
      .eq("idempotency_key", key)
      .in("status", ["pending", "failed"]);
    if (queueError) throw queueError;
    console.warn(`Transactional email ${key} queued until ${missing} is configured.`);
    return { sent: false, skipped: true };
  }

  const now = new Date();
  const staleBefore = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const claim = () => admin.from("transactional_email_log")
    .update({ status: "sending", error_message: null, updated_at: now.toISOString() })
    .eq("idempotency_key", key)
    .in("status", ["pending", "failed"])
    .select("idempotency_key")
    .maybeSingle();

  let { data: claimed, error: claimError } = await claim();
  if (claimError) throw claimError;
  if (!claimed) {
    // Recover a worker that died after claiming the outbox row. Resend's
    // idempotency key prevents a duplicate message if the first send succeeded
    // but its response was lost before the status update was committed.
    const staleClaim = await admin.from("transactional_email_log")
      .update({ status: "sending", error_message: null, updated_at: now.toISOString() })
      .eq("idempotency_key", key)
      .eq("status", "sending")
      .lt("updated_at", staleBefore)
      .select("idempotency_key")
      .maybeSingle();
    if (staleClaim.error) throw staleClaim.error;
    claimed = staleClaim.data;
  }
  if (!claimed) return { sent: false, skipped: true };

  const event = booking.event;
  const eventName = event?.title || "your event";
  const location = [event?.venue_name, event?.city].filter(Boolean).join(", ") || "Location to be confirmed";
  const ticketTotal = money(Number(booking.total_price), event?.currency || "MYR");
  let subject = "Your Evently update";
  let heading = "An update about your booking";
  let message = "Your Evently booking has been updated.";
  let detailLabel = "Booking details";

  if (emailType === "ticket_confirmed") {
    subject = `Your ticket is confirmed — ${eventName}`;
    heading = "Your ticket is confirmed";
    message = "Your payment is confirmed and your ticket is ready. Keep this email handy when you attend.";
    detailLabel = "Ticket code";
  } else if (emailType === "refund_confirmed") {
    subject = `Refund processed — ${eventName}`;
    heading = "Your refund has been processed";
    message = "Stripe has confirmed a refund for your booking. The time it takes to appear depends on your payment method and bank.";
    detailLabel = "Refund reference";
  } else {
    subject = `Event cancelled — ${eventName}`;
    heading = "This event has been cancelled";
    message = "The organizer cancelled this event. Review your booking details and any payment refund update in My bookings.";
    detailLabel = "Booking reference";
  }

  const value = emailType === "ticket_confirmed"
    ? booking.ticket_code || booking.id
    : emailType === "refund_confirmed"
      ? referenceId || "Refund processed"
      : booking.id;
  const totalRow = emailType === "ticket_confirmed"
    ? `<tr><td style="padding:8px 0;color:#6c6578">Total paid</td><td style="padding:8px 0;text-align:right;font-weight:700">${escapeHtml(ticketTotal)}</td></tr>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f5f3fa;font-family:Arial,Helvetica,sans-serif;color:#211b2c"><div style="max-width:600px;margin:36px auto;padding:0 16px"><div style="background:#fff;border:1px solid #ebe6f2;border-radius:20px;overflow:hidden"><div style="padding:26px 30px;background:#f3efff;border-bottom:1px solid #e9e1fa"><div style="font-size:22px;font-weight:800;letter-spacing:-.5px;color:#5c3ab8">evently<span style="color:#9a78e5">.</span></div></div><div style="padding:30px"><h1 style="margin:0 0 12px;font-size:25px;letter-spacing:-.5px">${escapeHtml(heading)}</h1><p style="margin:0 0 24px;line-height:1.6;color:#5e5868">${escapeHtml(message)}</p><div style="padding:20px;border-radius:14px;background:#faf9fc;border:1px solid #eeeaf4"><div style="font-size:17px;font-weight:700;margin-bottom:14px">${escapeHtml(eventName)}</div><div style="color:#625c6d;font-size:14px;line-height:1.7">${escapeHtml(event ? date(event.starts_at) : "Date to be confirmed")}<br>${escapeHtml(location)}</div><table role="presentation" style="border-collapse:collapse;width:100%;margin-top:16px;font-size:14px"><tr><td style="padding:8px 0;color:#6c6578">${escapeHtml(detailLabel)}</td><td style="padding:8px 0;text-align:right;font-weight:700;word-break:break-all">${escapeHtml(value)}</td></tr><tr><td style="padding:8px 0;color:#6c6578">Tickets</td><td style="padding:8px 0;text-align:right;font-weight:700">${booking.quantity}</td></tr>${totalRow}</table></div><p style="margin:24px 0 0;color:#777181;font-size:13px;line-height:1.6">You can review your reservations and ticket status from your Evently account.</p></div></div><p style="text-align:center;color:#9992a5;font-size:12px;margin:18px 0">Evently · Event discovery and ticket booking</p></div></body></html>`;
  const text = `${heading}\n\n${message}\n\n${eventName}\n${event ? date(event.starts_at) : "Date to be confirmed"}\n${location}\n${detailLabel}: ${value}\nTickets: ${booking.quantity}${emailType === "ticket_confirmed" ? `\nTotal paid: ${ticketTotal}` : ""}\n\nYou can review your reservations in your Evently account.`;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key.slice(0, 256),
      },
      body: JSON.stringify({ from, to: [recipient], subject, html, text }),
    });
    const result = await response.json().catch(() => ({})) as { id?: string; message?: string };
    if (!response.ok) throw new Error(result.message || `Email provider returned ${response.status}.`);
    const { error: sentError } = await admin.from("transactional_email_log")
      .update({ status: "sent", provider_message_id: result.id ?? null, sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("idempotency_key", key);
    if (sentError) throw sentError;
    return { sent: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email delivery failed.";
    await admin.from("transactional_email_log")
      .update({ status: "failed", error_message: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("idempotency_key", key);
    throw error;
  }
}
