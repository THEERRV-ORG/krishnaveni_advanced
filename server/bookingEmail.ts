import nodemailer from 'nodemailer';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore/lite';
import type { Appointment, ClinicInfo } from '../src/types.js';
import { INITIAL_CLINIC_INFO } from '../src/data/initialData.js';
import { serverFirestore } from './firestore.js';

// Same format as firestore.rules accepts.
const BOOKING_ID = /^APT-\d{4}-[A-HJ-NP-Z2-9]{6}$/;

/**
 * The two emails mirror two of the WhatsApp messages (server/whatsappMsg91.ts), word for word:
 *   pending   -> "New Booking Request", to the doctor, when a patient asks for a time
 *   confirmed -> "Appointment Confirmed", to the patient, when an admin approves it
 */
export type BookingEmailEvent = 'pending' | 'confirmed';

// The booking status each event requires. Keep in step with firestore.rules (statusForEvent).
const STATUS_FOR_EVENT: Record<BookingEmailEvent, string> = { pending: 'Pending', confirmed: 'Confirmed' };

export interface BookingEmailResult {
  status: number;
  message: string;
}

interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  notify: string;
}

function smtpConfig(): SmtpConfig | null {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, CLINIC_NOTIFY_EMAIL } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !CLINIC_NOTIFY_EMAIL) return null;
  return {
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 465,
    user: SMTP_USER,
    pass: SMTP_PASS,
    from: SMTP_FROM || SMTP_USER,
    notify: CLINIC_NOTIFY_EMAIL,
  };
}

/** The public address of the site, for the buttons in the emails. Empty when it is not known. */
function siteUrl(): string {
  const configured = process.env.SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel}` : '';
}

/**
 * Sends the email for one booking event, at most once.
 * The booking is read from Firestore, never taken from the request.
 */
export async function sendBookingEmails(bookingId: unknown, event: unknown): Promise<BookingEmailResult> {
  if (typeof bookingId !== 'string' || !BOOKING_ID.test(bookingId)) {
    return { status: 400, message: 'Invalid booking ID.' };
  }
  if (event !== 'pending' && event !== 'confirmed') {
    return { status: 400, message: "Invalid event. Must be pending or confirmed." };
  }
  const smtp = smtpConfig();
  if (!smtp) return { status: 503, message: 'Email is not set up on the server.' };
  const store = serverFirestore();
  if (!store) return { status: 503, message: 'Firebase is not set up on the server.' };

  const snap = await getDoc(doc(store, 'appointments', bookingId));
  if (!snap.exists()) return { status: 404, message: 'No booking has that ID.' };
  const apt = snap.data() as Appointment;
  // The event must match what has actually happened to the booking (firestore.rules enforces the same).
  if (apt.status !== STATUS_FOR_EVENT[event]) {
    return { status: 409, message: `Booking is not ${STATUS_FOR_EVENT[event].toLowerCase()}, so '${event}' was not sent.` };
  }

  // A marker document per booking and event that can only be created once (see firestore.rules),
  // so each email is sent at most once however often this is called.
  try {
    await setDoc(doc(store, 'bookingEmails', `${bookingId}_${event}`), { sentAt: serverTimestamp() });
  } catch (err) {
    if ((err as { code?: string }).code === 'permission-denied') {
      console.warn(`[booking-email] ${bookingId}_${event}: marker refused. Already emailed, or firestore.rules not deployed.`);
      return { status: 409, message: 'This email was already sent.' };
    }
    throw err;
  }

  const clinic = ((await getDoc(doc(store, 'settings', 'clinic'))).data() as ClinicInfo | undefined) ?? INITIAL_CLINIC_INFO;
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: { user: smtp.user, pass: smtp.pass },
  });

  try {
    if (event === 'pending') {
      await transport.sendMail({ from: smtp.from, to: smtp.notify, replyTo: apt.patientEmail, ...renderDoctorEmail(apt, siteUrl()) });
    } else {
      await transport.sendMail({ from: smtp.from, to: apt.patientEmail, replyTo: clinic.email, ...renderPatientEmail(apt, clinic, siteUrl()) });
    }
  } catch (err) {
    console.error(`[booking-email] ${bookingId}_${event} failed:`, err);
    return { status: 502, message: 'The email could not be sent.' };
  }
  return { status: 200, message: 'Email sent.' };
}

// ---------------------------------------------------------------- templates

interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const DOCTOR = 'Dr. P. Sai Tejaswini';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(heading: string, body: string): string {
  return `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f5f8f9;font-family:Arial,Helvetica,sans-serif;color:#14233a">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d3dee3;border-radius:8px;overflow:hidden">
    <div style="background:#003078;padding:20px 24px">
      <div style="color:#ffffff;font-size:16px;font-weight:bold;letter-spacing:0.02em">KRISHNAVENI <span style="color:#10a9cc">ADVANCED</span></div>
      <div style="color:#cfdbec;font-size:12px;margin-top:2px">Physiotherapy &amp; Rehabilitation Services</div>
    </div>
    <div style="padding:24px">
      <h1 style="margin:0 0 16px;font-size:20px;font-weight:normal;font-family:Georgia,serif">${escapeHtml(heading)}</h1>
      ${body}
    </div>
  </div>
</body></html>`;
}

const paragraph = (text: string) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;white-space:pre-line">${escapeHtml(text)}</p>`;

// The lines of details, one per line, as in the WhatsApp message.
const detailLines = (lines: string[]) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:1.8;white-space:pre-line">${lines.map(escapeHtml).join('<br>')}</p>`;

function buttons(items: { label: string; href: string }[]): string {
  const links = items.filter(item => item.href);
  if (links.length === 0) return '';
  return `<p style="margin:20px 0 0">${links
    .map(
      item =>
        `<a href="${escapeHtml(item.href)}" style="display:inline-block;margin:0 8px 8px 0;border:1px solid #0048a8;color:#0048a8;text-decoration:none;font-weight:bold;font-size:14px;padding:10px 18px;border-radius:6px">${escapeHtml(item.label)}</a>`,
    )
    .join('')}</p>`;
}

/** "Appointment Confirmed": to the patient when an admin approves the booking. */
export function renderPatientEmail(apt: Appointment, clinic: ClinicInfo, site: string): RenderedEmail {
  const heading = 'Appointment Confirmed';
  const greeting = `Hello ${apt.patientName} , your online consultation at Krishnaveni Physio and Rehab is confirmed!`;
  const details = [
    `📅 Date: ${apt.date}`,
    `🕐 Time: ${apt.timeSlot}`,
    `👩‍⚕️ Doctor: ${DOCTOR}`,
    `🔗 Google Meet: ${apt.meetingLink || ''}`,
    `🔖 Booking ID: ${apt.id}`,
  ];
  const note = 'Please keep your reports ready and join 5 minutes before your appointment.';
  const change = 'To reschedule or change your appointment, simply reply to this message or give us a call.';
  const footer = 'Krishnaveni Advanced Physiotherapy';
  const callHref = `tel:${clinic.phone.replace(/[^\d+]/g, '')}`;
  const trackHref = site ? `${site}/track?track=${encodeURIComponent(apt.id)}` : '';

  const html = layout(
    heading,
    paragraph(greeting) +
      detailLines(details) +
      paragraph(note) +
      paragraph(change) +
      paragraph(footer) +
      buttons([{ label: 'Call', href: callHref }, { label: 'Track Booking', href: trackHref }]),
  );
  const text = [heading, greeting, '', ...details, '', note, '', change, '', footer, '', `Call: ${clinic.phone}`, ...(trackHref ? [`Track Booking: ${trackHref}`] : [])].join('\n');
  return { subject: heading, html, text };
}

/** "New Booking Request": to the doctor when a patient asks for a time. */
export function renderDoctorEmail(apt: Appointment, site: string): RenderedEmail {
  const heading = 'New Booking Request';
  const greeting = `Hi ${DOCTOR} , you have received a new booking request 🔔`;
  const details = [
    `👤 Patient: ${apt.patientName} | ${apt.patientAge ? String(apt.patientAge) : '—'} , ${apt.patientGender || '—'}`,
    `📅 Date: ${apt.date}`,
    `🕐 Time: ${apt.timeSlot}`,
    `📞 Phone: ${apt.patientPhone}`,
    `📧 Email: ${apt.patientEmail}`,
    `🩺 Complaint: ${apt.problemDescription || '—'}`,
    `🔖 Booking ID: ${apt.id}`,
  ];
  const note = 'Please log in to the admin panel to approve or reject this appointment.';
  const footer = 'Krishnaveni Physio and Rehab';
  const adminHref = site ? `${site}/#admin` : '';

  const html = layout(
    heading,
    paragraph(greeting) +
      detailLines(details) +
      paragraph(note) +
      paragraph(footer) +
      buttons([{ label: 'Open Admin Panel', href: adminHref }, { label: 'View Website', href: site }]),
  );
  const text = [heading, greeting, '', ...details, '', note, '', footer, '', ...(site ? [`Open Admin Panel: ${adminHref}`, `View Website: ${site}`] : [])].join('\n');
  return { subject: heading, html, text };
}
