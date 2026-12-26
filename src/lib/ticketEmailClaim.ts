// When a ticket order's email may be sent, and which orders "Mis entradas"
// finds, as SQL. Apart from ticketEmailSend.ts and with no "@/" imports, so the
// tests run these statements against the real migrations.

/** Automatic attempts per order; after that only the admin or the buyer sends. */
export const MAX_EMAIL_ATTEMPTS = 3;
/** A claim older than this is a worker that died mid-send: retry it. */
const STALE_SENDING = "-10 minutes";

/** Minutes until a buyer can ask for the same purchase again ("Mis entradas"). */
export const RESEND_WAIT_MINUTES = 10;
/**
 * From this many emails on, a buyer gets the same purchase once a day: anyone
 * can type someone else's address, and must not be able to flood their inbox.
 * After a failed send (email_error) the short wait applies: nothing arrived.
 */
export const DAILY_AFTER_SENDS = 5;

/**
 * Who asks for the email: the payment confirmation (once per order), the admin
 * button (always sends) or the buyer from "Mis entradas" (limited, see above).
 */
export type EmailSender = "auto" | "admin" | "buyer";

/**
 * Takes an order for sending: ?1 Bold order id, ?2 EmailSender. Only the caller
 * whose UPDATE changed the row sends.
 */
export const CLAIM_EMAIL_SQL = `UPDATE ticket_orders
   SET email_status = 'sending', email_attempt_at = datetime('now'),
       email_attempts = email_attempts + 1
 WHERE bold_order_id = ?1 AND status = 'completed' AND tickets_issued = 1
   AND (?2 = 'admin'
        OR (?2 = 'buyer'
            AND (email_attempt_at IS NULL
                 OR email_attempt_at < datetime('now',
                      CASE WHEN email_attempts < ${DAILY_AFTER_SENDS} OR email_error IS NOT NULL
                           THEN '-${RESEND_WAIT_MINUTES} minutes' ELSE '-1 day' END)))
        OR (?2 = 'auto'
            AND (email_status IS NULL
                 OR (email_status = 'failed' AND email_sent_at IS NULL
                     AND email_attempts < ${MAX_EMAIL_ATTEMPTS})
                 OR (email_status = 'sending' AND email_attempts <= ${MAX_EMAIL_ATTEMPTS}
                     AND email_attempt_at < datetime('now', '${STALE_SENDING}')))))`;

/**
 * Paid orders made with an email (?1) for events whose last day is
 * not before the door day ?2, soonest first. By day, not by start time as in
 * the events list: whoever looks for their QR at the door arrives after the
 * event began. Hidden events count too. `no_tickets` marks a paid order whose
 * tickets were never issued: they must be before sending.
 */
export const UPCOMING_ORDERS_SQL = `SELECT o.bold_order_id,
       NOT EXISTS (SELECT 1 FROM tickets t WHERE t.ticket_order_id = o.id) AS no_tickets
  FROM ticket_orders o
  JOIN events e ON e.id = o.event_id
 WHERE lower(o.buyer_email) = lower(?1)
   AND o.status = 'completed'
   AND substr(COALESCE(NULLIF(e.end_date, ''), e.event_date), 1, 10) >= ?2
 ORDER BY e.event_date, o.id
 LIMIT 10`;
