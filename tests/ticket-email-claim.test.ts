import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  CLAIM_EMAIL_SQL,
  DAILY_AFTER_SENDS,
  RESEND_WAIT_MINUTES,
  UPCOMING_ORDERS_SQL,
  type EmailSender,
} from "../src/lib/ticketEmailClaim.ts";

// The real migrations, so a renamed column fails here and not in production.
function database(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).sort()) db.exec(readFileSync(new URL(file, dir), "utf8"));
  db.exec("DELETE FROM ticket_orders; DELETE FROM events;");
  return db;
}

function addEvent(db: DatabaseSync, id: number, start: string, end: string | null = null, visible = 1) {
  db.prepare(
    `INSERT INTO events (id, slug, name_es, event_date, end_date, price, capacity, visible)
     VALUES (?, ?, 'Evento', ?, ?, 35000, 100, ?)`
  ).run(id, `event-${id}`, start, end, visible);
}

interface OrderOptions {
  event?: number;
  email?: string;
  status?: string;
  issued?: number;
  emailStatus?: string | null;
  attempts?: number;
  /** SQLite modifier for the last attempt, e.g. "-9 minutes"; null = never sent. */
  lastAttempt?: string | null;
  sent?: boolean;
}

function addOrder(db: DatabaseSync, id: string, o: OrderOptions = {}) {
  db.prepare(
    `INSERT INTO ticket_orders
       (bold_order_id, status, amount, event_id, event_name, unit_price, quantity, buyer_name,
        buyer_email, access_token, tickets_issued, email_status, email_attempts,
        email_attempt_at, email_sent_at)
     VALUES (?, ?, 35000, ?, 'Evento', 35000, 1, 'Ana', ?, ?, ?, ?, ?,
             datetime('now', ?), CASE WHEN ? THEN datetime('now') END)`
  ).run(
    id,
    o.status ?? "completed",
    o.event ?? 1,
    o.email ?? "ana@example.com",
    `token-${id}`,
    o.issued ?? 1,
    o.emailStatus === undefined ? "sent" : o.emailStatus,
    o.attempts ?? 1,
    o.lastAttempt === undefined ? "-1 hour" : o.lastAttempt,
    o.sent === false ? 0 : 1
  );
}

const claim = (db: DatabaseSync, id: string, sender: EmailSender) =>
  Number(db.prepare(CLAIM_EMAIL_SQL).run(id, sender).changes) === 1;
const find = (db: DatabaseSync, email: string, day: string) =>
  db.prepare(UPCOMING_ORDERS_SQL).all(email, day).map((r) => r.bold_order_id);

test("a buyer gets a purchase again only after the wait, and only once", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00");
  addOrder(db, "recent", { lastAttempt: `-${RESEND_WAIT_MINUTES - 1} minutes` });
  addOrder(db, "due", { lastAttempt: `-${RESEND_WAIT_MINUTES + 1} minutes` });
  addOrder(db, "never", { emailStatus: "skipped", attempts: 0, lastAttempt: null, sent: false });
  assert.equal(claim(db, "recent", "buyer"), false);
  assert.equal(claim(db, "due", "buyer"), true);
  assert.equal(claim(db, "due", "buyer"), false, "a second request right after sends nothing");
  assert.equal(claim(db, "never", "buyer"), true, "orders from before the email exist too");
});

test("after several emails a buyer gets one a day", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00");
  addOrder(db, "last-free", { attempts: DAILY_AFTER_SENDS - 1, lastAttempt: "-1 hour" });
  addOrder(db, "same-day", { attempts: DAILY_AFTER_SENDS, lastAttempt: "-23 hours" });
  addOrder(db, "next-day", { attempts: 40, lastAttempt: "-25 hours" });
  assert.equal(claim(db, "last-free", "buyer"), true);
  assert.equal(claim(db, "same-day", "buyer"), false);
  assert.equal(claim(db, "next-day", "buyer"), true);
});

test("a failed send never makes the buyer wait a day", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00");
  addOrder(db, "failed", { attempts: 40, lastAttempt: `-${RESEND_WAIT_MINUTES + 1} minutes` });
  db.exec("UPDATE ticket_orders SET email_error = '429: rate limit'");
  assert.equal(claim(db, "failed", "buyer"), true);
  assert.equal(claim(db, "failed", "buyer"), false, "the short wait still applies");
});

test("finds a paid order whose tickets were never issued, and says so", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00");
  addOrder(db, "issued");
  addOrder(db, "missing", { issued: 0 });
  db.exec(`INSERT INTO tickets (ticket_order_id, event_id, code)
           SELECT id, event_id, 'CODE000001' FROM ticket_orders WHERE bold_order_id = 'issued'`);
  const rows = db.prepare(UPCOMING_ORDERS_SQL).all("ana@example.com", "2026-12-26");
  assert.deepEqual(rows.map((r) => [r.bold_order_id, r.no_tickets]), [["issued", 0], ["missing", 1]]);
});

test("asking without a pause for a day sends a handful of emails", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00");
  addOrder(db, "a", { attempts: 1, lastAttempt: "-1 hour" });
  let sent = 0;
  // Every minute for 24 hours: the clock moves by ageing the last attempt.
  for (let minute = 0; minute < 24 * 60; minute++) {
    if (claim(db, "a", "buyer")) sent++;
    db.exec("UPDATE ticket_orders SET email_attempt_at = datetime(email_attempt_at, '-1 minute')");
  }
  assert.equal(sent, DAILY_AFTER_SENDS - 1);
});

test("unpaid orders are never sent, whoever asks", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00");
  addOrder(db, "pending", { status: "pending", issued: 0, emailStatus: null, lastAttempt: null });
  addOrder(db, "rejected", { status: "rejected", issued: 0, emailStatus: null, lastAttempt: null });
  addOrder(db, "no-tickets", { issued: 0, emailStatus: null, lastAttempt: null });
  for (const id of ["pending", "rejected", "no-tickets"])
    for (const sender of ["auto", "admin", "buyer"] as const)
      assert.equal(claim(db, id, sender), false, `${id} · ${sender}`);
});

test("the admin always sends; the confirmation sends once, with 3 attempts", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00");
  addOrder(db, "sent", { lastAttempt: "-1 minutes", attempts: 9 });
  assert.equal(claim(db, "sent", "admin"), true);
  addOrder(db, "new", { emailStatus: null, attempts: 0, lastAttempt: null, sent: false });
  assert.equal(claim(db, "new", "auto"), true);
  assert.equal(claim(db, "new", "auto"), false, "the webhook and the receipt race");
  addOrder(db, "done", {});
  assert.equal(claim(db, "done", "auto"), false);
  addOrder(db, "failed", { emailStatus: "failed", attempts: 2, sent: false });
  assert.equal(claim(db, "failed", "auto"), true);
  addOrder(db, "given-up", { emailStatus: "failed", attempts: 3, sent: false });
  assert.equal(claim(db, "given-up", "auto"), false);
  addOrder(db, "died", { emailStatus: "sending", attempts: 3, lastAttempt: "-11 minutes", sent: false });
  assert.equal(claim(db, "died", "auto"), true);
});

test("finds the paid purchases of that email only, soonest event first", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00", "2027-01-17");
  addEvent(db, 2, "2027-01-10T18:00", null, 0);
  addOrder(db, "later", { event: 1, email: "Ana@Example.com" });
  addOrder(db, "sooner-hidden-event", { event: 2 });
  addOrder(db, "someone-else", { email: "ana@example.com.co" });
  addOrder(db, "unpaid", { status: "pending", issued: 0 });
  addOrder(db, "rejected", { status: "rejected", issued: 0 });
  assert.deepEqual(find(db, "ANA@example.com", "2026-12-26"), ["sooner-hidden-event", "later"]);
  assert.deepEqual(find(db, "%", "2026-12-26"), []);
  assert.deepEqual(find(db, "nobody@example.com", "2026-12-26"), []);
});

test("an event's tickets can be found until its last day ends at the door", () => {
  const db = database();
  addEvent(db, 1, "2027-01-15T20:00", "2027-01-17");
  addEvent(db, 2, "2027-01-15T20:00", "");
  addOrder(db, "three-days", { event: 1 });
  addOrder(db, "one-day", { event: 2 });
  assert.deepEqual(find(db, "ana@example.com", "2027-01-15"), ["three-days", "one-day"]);
  assert.deepEqual(find(db, "ana@example.com", "2027-01-17"), ["three-days"]);
  assert.deepEqual(find(db, "ana@example.com", "2027-01-18"), []);
});
