import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore/lite';
import type { Appointment } from '../src/types.js';
import { serverFirestore } from './firestore.js';

// Booking IDs accepted by this module.
const BOOKING_ID = /^APT-\d{4}-[A-HJ-NP-Z2-9]{6}$/;

export type WhatsAppEvent = 'pending' | 'confirmed' | 'cancelled';

// The booking status each event requires. Keep in step with firestore.rules (statusForEvent).
const STATUS_FOR_EVENT: Record<WhatsAppEvent, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
};

export interface WhatsAppNotifyResult {
  status: number;
  message: string;
}

function msg91Config() {
  const authKey = process.env.MSG91_AUTH_KEY || '';
  const senderNumber = process.env.MSG91_SENDER_NUMBER || '';
  const templatePending = process.env.MSG91_TEMPLATE_PENDING || '';
  const templateConfirmed = process.env.MSG91_TEMPLATE_CONFIRMED || '';
  const templateRejected = process.env.MSG91_TEMPLATE_REJECTED || '';
  const templateDoctorAlert = process.env.MSG91_TEMPLATE_DOCTOR_ALERT || '';
  const doctorNumber = process.env.DOCTOR_WHATSAPP_NUMBER || '';
  return { authKey, senderNumber, templatePending, templateConfirmed, templateRejected, templateDoctorAlert, doctorNumber };
}

function normalisePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

type TemplateVar = { name: string; value: string };

/** Send a single MSG91 WhatsApp template message. Returns true on success. */
async function sendMsg91Template(
  authKey: string,
  senderNumber: string,
  toNumber: string,
  templateName: string,
  variables: TemplateVar[],
): Promise<boolean> {
  if (!authKey || !templateName) return false;

  const components: Record<string, { type: string; value: string; parameter_name: string }> = {};
  for (const v of variables) {
    components[`body_${v.name}`] = { type: 'text', value: String(v.value), parameter_name: v.name };
  }

  const payload = {
    integrated_number: senderNumber,
    content_type: 'template',
    payload: {
      messaging_product: 'whatsapp',
      type: 'template',
      template: {
        name: templateName,
        language: { code: 'en', policy: 'deterministic' },
        to_and_components: [
          {
            to: [toNumber],
            components,
          },
        ],
      },
    },
  };

  try {
    const res = await fetch('https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/', {
      method: 'POST',
      headers: {
        authkey: authKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data: unknown = await res.json();
    if (!res.ok) {
      console.error(`[whatsapp-msg91] MSG91 error for ${toNumber} (${templateName}):`, data);
      return false;
    }
    console.log(`[whatsapp-msg91] Sent ${templateName} to ${toNumber}`);
    return true;
  } catch (err) {
    console.error(`[whatsapp-msg91] Network error sending ${templateName} to ${toNumber}:`, err);
    return false;
  }
}

const WEBSITE_URL = 'https://krishnaveniphysio.in';

/**
 * Reads the booking from Firestore and sends the appropriate WhatsApp messages.
 * Never throws; failures are logged and a result object is returned.
 */
export async function sendWhatsAppNotifications(
  bookingId: unknown,
  event: WhatsAppEvent,
): Promise<WhatsAppNotifyResult> {
  if (typeof bookingId !== 'string' || !BOOKING_ID.test(bookingId)) {
    return { status: 400, message: 'Invalid booking ID.' };
  }

  const cfg = msg91Config();
  if (!cfg.authKey) {
    return { status: 503, message: 'MSG91 is not configured (MSG91_AUTH_KEY missing).' };
  }

  const store = serverFirestore();
  if (!store) return { status: 503, message: 'Firebase is not set up on the server.' };

  const snap = await getDoc(doc(store, 'appointments', bookingId));
  if (!snap.exists()) return { status: 404, message: 'No booking has that ID.' };

  const apt = snap.data() as Appointment;

  // The event must match what has actually happened to the booking (firestore.rules enforces the same).
  if (apt.status !== STATUS_FOR_EVENT[event]) {
    return { status: 409, message: `Booking is not ${STATUS_FOR_EVENT[event].toLowerCase()}, so '${event}' was not sent.` };
  }

  const hasTemplate =
    event === 'pending' ? Boolean(cfg.templatePending || cfg.templateDoctorAlert)
    : event === 'confirmed' ? Boolean(cfg.templateConfirmed)
    : Boolean(cfg.templateRejected);
  if (!hasTemplate) {
    return { status: 503, message: `No template configured for event '${event}'.` };
  }

  const patientPhone = normalisePhone(apt.patientPhone || '');
  if (!patientPhone || patientPhone.length < 10) {
    return { status: 422, message: 'Patient has no valid phone number.' };
  }

  // A marker document per booking and event that can only be created once (see firestore.rules),
  // so each notification is sent at most once however often this is called. If the send then fails,
  // it is not retried automatically.
  try {
    await setDoc(doc(store, 'whatsappMarkers', `${bookingId}_${event}`), { sentAt: serverTimestamp() });
  } catch (err) {
    if ((err as { code?: string }).code === 'permission-denied') {
      console.warn(`[whatsapp-msg91] ${bookingId}_${event}: marker refused. Already sent, or firestore.rules not deployed.`);
      return { status: 409, message: 'This notification was already sent.' };
    }
    throw err;
  }

  const results: boolean[] = [];

  // Doctor number: Firestore overrides env var so admin can change it without redeploying.
  let doctorNumber = cfg.doctorNumber;
  try {
    const clinicSnap = await getDoc(doc(store, 'settings', 'clinic'));
    const firestorePhone = (clinicSnap.data() as { doctorWhatsapp?: string } | undefined)?.doctorWhatsapp?.trim();
    if (firestorePhone) doctorNumber = firestorePhone;
  } catch {
    // Fall through to env var
  }

  if (event === 'pending') {
    // Template 1: booking_pending → patient
    if (cfg.templatePending) {
      const sent = await sendMsg91Template(
        cfg.authKey, cfg.senderNumber, patientPhone,
        cfg.templatePending,
        [
          { name: 'patient_name', value: apt.patientName },
          { name: 'date', value: apt.date },
          { name: 'time', value: apt.timeSlot },
          { name: 'booking_id', value: bookingId },
        ],
      );
      results.push(sent);
    }

    // Template 3: new_booking_alert → doctor (only if doctor number is configured)
    if (cfg.templateDoctorAlert && doctorNumber) {
      const doctorPhone = normalisePhone(doctorNumber);
      const sent = await sendMsg91Template(
        cfg.authKey, cfg.senderNumber, doctorPhone,
        cfg.templateDoctorAlert,
        [
          { name: 'patient_name', value: apt.patientName },
          { name: 'age', value: apt.patientAge ? String(apt.patientAge) : '—' },
          { name: 'gender', value: apt.patientGender || '—' },
          { name: 'date', value: apt.date },
          { name: 'time', value: apt.timeSlot },
          { name: 'patient_phone', value: apt.patientPhone },
          { name: 'patient_email', value: apt.patientEmail },
          { name: 'complaint', value: apt.problemDescription || '—' },
          { name: 'booking_id', value: bookingId },
        ],
      );
      results.push(sent);
    }
  } else if (event === 'confirmed') {
    // Template 2: booking_confirmed → patient (with meet link)
    if (cfg.templateConfirmed) {
      const sent = await sendMsg91Template(
        cfg.authKey, cfg.senderNumber, patientPhone,
        cfg.templateConfirmed,
        [
          { name: 'patient_name', value: apt.patientName },
          { name: 'date', value: apt.date },
          { name: 'time', value: apt.timeSlot },
          { name: 'meet_link', value: apt.meetingLink || '' },
          { name: 'booking_id', value: bookingId },
        ],
      );
      results.push(sent);
    }
  } else if (event === 'cancelled') {
    // Template 4: booking_rejected → patient
    if (cfg.templateRejected) {
      const sent = await sendMsg91Template(
        cfg.authKey, cfg.senderNumber, patientPhone,
        cfg.templateRejected,
        [
          { name: 'patient_name', value: apt.patientName },
          { name: 'date', value: apt.date },
          { name: 'time', value: apt.timeSlot },
          { name: 'booking_id', value: bookingId as string },
        ],
      );
      results.push(sent);
    }
  }

  if (results.length === 0) {
    return { status: 503, message: `No template configured for event '${event}'.` };
  }

  const anySuccess = results.some(Boolean);
  return anySuccess
    ? { status: 200, message: 'WhatsApp notification(s) sent.' }
    : { status: 502, message: 'WhatsApp notification(s) failed to send.' };
}
