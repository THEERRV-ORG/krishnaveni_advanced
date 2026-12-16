import type { Appointment } from '../src/types.js';

// Creates and removes the clinic's Google Calendar events, each with its own Google Meet link.
// The clinic signs in once (scripts/google-calendar-auth.ts); the refresh token it gets is kept in
// the server's environment. No Google library is needed: these are plain REST calls.

const TIME_ZONE = 'Asia/Kolkata';
const DOCTOR = 'Dr. P. Sai Tejaswini';

export interface GoogleCalendarConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  calendarId: string;
}

export interface CalendarEvent {
  eventId: string;
  meetingLink: string;
}

/** The Google settings, or null while they are not all set. */
export function googleCalendarConfig(): GoogleCalendarConfig | null {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_CALENDAR_ID } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) return null;
  return {
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    refreshToken: GOOGLE_REFRESH_TOKEN,
    calendarId: GOOGLE_CALENDAR_ID || 'primary',
  };
}

let cachedToken: { value: string; expires: number } | null = null;

async function accessToken(cfg: GoogleCalendarConfig): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(`Google sign-in failed (${data.error ?? res.status}). Run scripts/google-calendar-auth.ts again.`);
  }
  cachedToken = { value: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return cachedToken.value;
}

async function calendarFetch(cfg: GoogleCalendarConfig, path: string, init: RequestInit = {}): Promise<Response> {
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cfg.calendarId)}/events${path}`;
  return fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${await accessToken(cfg)}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
    signal: AbortSignal.timeout(15_000),
  });
}

interface GoogleEvent {
  id?: string;
  status?: string;
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
}

function meetLinkOf(event: GoogleEvent): string {
  return event.hangoutLink || event.conferenceData?.entryPoints?.find(e => e.entryPointType === 'video')?.uri || '';
}

// "10:00 AM - 10:45 AM" (or just "10:00 AM") on "2026-12-20" -> local date-time strings for the
// event's start and end. Without an end time, the booking's duration is used.
function eventTimes(apt: Appointment): { start: string; end: string } {
  const slot = /^(\d{1,2}):(\d{2})\s*(AM|PM)(?:\s*[-–—]\s*(\d{1,2}):(\d{2})\s*(AM|PM))?/i.exec(apt.timeSlot.trim());
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(apt.date);
  if (!slot || !day) throw new Error(`Cannot read the booking time "${apt.date} ${apt.timeSlot}".`);
  const at = (hour: string, minute: string, half: string) => {
    const hours = (Number(hour) % 12) + (half.toUpperCase() === 'PM' ? 12 : 0);
    return Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), hours, Number(minute));
  };
  const startMs = at(slot[1], slot[2], slot[3]);
  let endMs = slot[4] ? at(slot[4], slot[5], slot[6]) : 0;
  if (endMs <= startMs) endMs = startMs + (apt.durationMinutes || 45) * 60_000;
  const local = (ms: number) => new Date(ms).toISOString().slice(0, 19); // no time-zone suffix: TIME_ZONE applies
  return { start: local(startMs), end: local(endMs) };
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Adds the booking to the clinic calendar with a new Google Meet link. */
export async function createMeetingEvent(cfg: GoogleCalendarConfig, apt: Appointment): Promise<CalendarEvent> {
  const { start, end } = eventTimes(apt);
  const res = await calendarFetch(cfg, '?conferenceDataVersion=1', {
    method: 'POST',
    body: JSON.stringify({
      summary: `Physiotherapy consultation: ${apt.patientName}`,
      // No medical details: calendars are often shared or shown on phone lock screens.
      description: [`Booking ID: ${apt.id}`, `Patient: ${apt.patientName}`, `Phone: +91 ${apt.patientPhone}`, `Online consultation with ${DOCTOR}`].join('\n'),
      start: { dateTime: start, timeZone: TIME_ZONE },
      end: { dateTime: end, timeZone: TIME_ZONE },
      conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    }),
  });
  if (!res.ok) throw new Error(`Google Calendar refused the event (${res.status}).`);
  const event = (await res.json()) as GoogleEvent;
  if (!event.id) throw new Error('Google Calendar did not return an event.');

  // The Meet link is sometimes added a moment after the event is created.
  let link = meetLinkOf(event);
  for (let attempt = 0; !link && attempt < 4; attempt++) {
    await sleep(700);
    const again = await calendarFetch(cfg, `/${encodeURIComponent(event.id)}`);
    if (again.ok) link = meetLinkOf((await again.json()) as GoogleEvent);
  }
  if (!link) {
    await deleteMeetingEvent(cfg, event.id).catch(() => {});
    throw new Error('Google did not create a Meet link for the event.');
  }
  return { eventId: event.id, meetingLink: link };
}

/** The existing event's Meet link, or null when the event is gone or cancelled. */
export async function findMeetingEvent(cfg: GoogleCalendarConfig, eventId: string): Promise<CalendarEvent | null> {
  const res = await calendarFetch(cfg, `/${encodeURIComponent(eventId)}`);
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) throw new Error(`Google Calendar could not read the event (${res.status}).`);
  const event = (await res.json()) as GoogleEvent;
  const link = meetLinkOf(event);
  return event.status === 'cancelled' || !link ? null : { eventId, meetingLink: link };
}

/** Removes the event. An event that is already gone counts as removed. */
export async function deleteMeetingEvent(cfg: GoogleCalendarConfig, eventId: string): Promise<void> {
  const res = await calendarFetch(cfg, `/${encodeURIComponent(eventId)}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Google Calendar could not remove the event (${res.status}).`);
  }
}
