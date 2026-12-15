import { doc, getDoc } from 'firebase/firestore/lite';
import type { Appointment } from '../src/types.js';
import { verifyAdmin } from './adminAuth.js';
import { serverFirestore } from './firestore.js';
import {
  createMeetingEvent,
  deleteMeetingEvent,
  findMeetingEvent,
  googleCalendarConfig,
} from './googleCalendar.js';

const BOOKING_ID = /^APT-\d{4}-[A-HJ-NP-Z2-9]{6}$/;

export interface CalendarResult {
  status: number;
  body: Record<string, unknown>;
}

const reply = (status: number, body: Record<string, unknown>): CalendarResult => ({ status, body });

/**
 * Admin-only. "create" puts an approved booking in the clinic calendar with its own Meet link
 * and returns both; "delete" takes the booking's event out again. The booking is read from
 * Firestore, never taken from the request. The browser saves the result on the booking
 * (the server has no write access to it).
 */
export async function handleCalendarRequest(authorization: string | undefined, body: unknown): Promise<CalendarResult> {
  const { action, bookingId } = (body ?? {}) as { action?: unknown; bookingId?: unknown };
  if ((action !== 'create' && action !== 'delete') || typeof bookingId !== 'string' || !BOOKING_ID.test(bookingId)) {
    return reply(400, { message: 'Invalid request.' });
  }

  const admin = await verifyAdmin(authorization);
  if (!admin.ok) return reply(admin.status, { message: admin.message });

  const cfg = googleCalendarConfig();
  if (!cfg) return reply(503, { code: 'not-configured', message: 'Google Calendar is not set up on the server.' });

  const store = serverFirestore();
  if (!store) return reply(503, { message: 'Firebase is not set up on the server.' });
  const snap = await getDoc(doc(store, 'appointments', bookingId));
  if (!snap.exists()) return reply(404, { message: 'No booking has that ID.' });
  const apt = snap.data() as Appointment;

  if (action === 'delete') {
    if (!apt.calendarEventId) return reply(200, { removed: false });
    await deleteMeetingEvent(cfg, apt.calendarEventId);
    return reply(200, { removed: true });
  }

  // Only a request waiting for approval, or one that was just approved, belongs in the calendar.
  if (apt.status !== 'Pending' && apt.status !== 'Confirmed') {
    return reply(409, { message: `A ${apt.status.toLowerCase()} booking cannot be added to the calendar.` });
  }
  // Asking twice must not create a second event.
  if (apt.calendarEventId) {
    const existing = await findMeetingEvent(cfg, apt.calendarEventId);
    if (existing) return reply(200, { ...existing });
  }
  return reply(200, { ...(await createMeetingEvent(cfg, apt)) });
}
