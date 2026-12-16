import type { ClinicInfo } from '../types';

// The text of the Privacy Policy and the Terms & Conditions. Plain data, rendered by LegalPage.
// Update LAST_UPDATED whenever either document changes.

export const LAST_UPDATED = '16 December 2026';

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface LegalDocument {
  title: string;
  intro: string;
  sections: LegalSection[];
}

export function privacyPolicy(clinic: ClinicInfo): LegalDocument {
  return {
    title: 'Privacy Policy',
    intro:
      `${clinic.name} ("we", "us") provides online physiotherapy consultations with ${clinic.doctorName}. ` +
      'This policy explains what personal information we collect through this website, why we collect it, and the choices you have.',
    sections: [
      {
        heading: 'What we collect',
        paragraphs: ['When you request a consultation we collect:'],
        bullets: [
          'Your full name, mobile number and email address.',
          'Your age, gender and city, if you choose to give them.',
          'The condition or concern you describe, which may be health information.',
          'The date, time, service and type of consultation you choose.',
          'Anything you send us yourself, for example scans or reports sent on WhatsApp or by email, and your messages to us.',
        ],
      },
      {
        heading: 'Why we use it',
        bullets: [
          'To schedule your consultation, confirm it and create your video link.',
          'To contact you about your booking by email, WhatsApp or phone.',
          'To prepare for and carry out your consultation, and to keep a record of your care.',
          'To answer your questions and to meet our legal duties.',
        ],
        paragraphs: ['We do not sell your information, and we do not use it for advertising.'],
      },
      {
        heading: 'Who we share it with',
        paragraphs: [
          'We use a few trusted services to run the booking. They handle your information only to provide that service to us:',
        ],
        bullets: [
          'Google: our booking records are stored with Google Firebase, the appointment is added to the clinic\'s Google Calendar, and the video consultation runs on Google Meet.',
          'MSG91 and WhatsApp: to send you booking messages on WhatsApp.',
          'Our email provider: to send you booking emails.',
        ],
      },
      {
        heading: 'Who can see it',
        paragraphs: [
          `Your booking details are visible to ${clinic.doctorName} and the clinic staff who manage appointments, who sign in with a protected account. We do not make them public. We may disclose information if the law requires it.`,
        ],
      },
      {
        heading: 'Cookies and tracking',
        paragraphs: [
          'This website does not use advertising or analytics trackers. The page fonts are loaded from Google Fonts, so Google can see your internet address when a page loads.',
        ],
      },
      {
        heading: 'Where it is stored',
        paragraphs: [
          'The services above keep data on their own servers, which may be outside India. We choose providers that protect data with reasonable security measures.',
        ],
      },
      {
        heading: 'How long we keep it',
        paragraphs: [
          'We keep your booking and care records for as long as we need them to look after you and to meet our legal duties. After that we delete them or remove your identity from them.',
        ],
      },
      {
        heading: 'Keeping it safe',
        paragraphs: [
          'Access to bookings needs a signed-in staff account, and our data is stored with providers that use encryption in transit. No website or storage system can be made completely secure, so please share only what you are comfortable sharing.',
        ],
      },
      {
        heading: 'Your choices',
        paragraphs: ['You can ask us to:'],
        bullets: [
          'Show you the information we hold about you.',
          'Correct anything that is wrong or out of date.',
          'Delete your information, unless we must keep it by law.',
          'Stop contacting you, or withdraw a consent you gave.',
        ],
      },
      {
        heading: 'Children',
        paragraphs: ['If the patient is under 18, a parent or guardian should make the booking and give the information.'],
      },
      {
        heading: 'Changes to this policy',
        paragraphs: [`If we change this policy, we will post the new version here with a new date. This version was last updated on ${LAST_UPDATED}.`],
      },
      {
        heading: 'Contact us',
        paragraphs: [`To use any of your choices or to ask a question, email ${clinic.email} or call ${clinic.phone}.`],
      },
    ],
  };
}

export function termsAndConditions(clinic: ClinicInfo): LegalDocument {
  return {
    title: 'Terms & Conditions',
    intro:
      `These terms apply when you use this website or book a consultation with ${clinic.name}. ` +
      'By booking, you confirm that you have read them and agree to them.',
    sections: [
      {
        heading: 'Our service',
        paragraphs: [
          `We offer online physiotherapy consultations by video with ${clinic.doctorName}. The information on this website is general. It does not replace an assessment of your own condition.`,
        ],
      },
      {
        heading: 'Not for emergencies',
        paragraphs: [
          'Online consultations are not for emergencies. If you have sudden weakness, trouble speaking, chest pain, breathing difficulty, a serious injury or any urgent problem, call 112 or go to the nearest hospital straight away.',
        ],
      },
      {
        heading: 'Booking and confirmation',
        bullets: [
          'Choosing a time sends us a request. It is not confirmed until the clinic approves it and you receive a confirmation by email or WhatsApp.',
          'We may decline a request, or ask to move it to another time. If so, we will tell you.',
          'The confirmation includes your video link. Please keep it private.',
        ],
      },
      {
        heading: 'What we need from you',
        bullets: [
          'Give correct and complete details, including anything about your health that matters.',
          'Join on time from a quiet place with a working phone or laptop and internet connection.',
          'Tell the physiotherapist if an exercise hurts, and stop if you feel unwell.',
          'Do not record the session without the physiotherapist\'s permission.',
        ],
      },
      {
        heading: 'Fees, changes and cancellations',
        paragraphs: [
          'The fee and payment details for a consultation are given to you when you book. To change or cancel a booking, contact us as early as you can using the details below so that the time can be offered to someone else.',
        ],
      },
      {
        heading: 'Health advice and results',
        paragraphs: [
          'Physiotherapy advice is based on what you tell us and what we can see on video. A video session has limits compared with a visit in person, and we may suggest you see a doctor or a physiotherapist in person. We cannot promise any particular result.',
        ],
      },
      {
        heading: 'Your information',
        paragraphs: ['How we handle your personal information is explained in our Privacy Policy.'],
      },
      {
        heading: 'This website',
        paragraphs: [
          'The text, images and design of this website belong to the clinic. Please do not copy them without permission. Patient reviews shown here come from our Google Business Profile and are shown as the reviewers wrote them.',
        ],
      },
      {
        heading: 'Our responsibility',
        paragraphs: [
          'We take care to give you safe and accurate advice. To the extent the law allows, we are not responsible for losses that were not reasonably foreseeable, or for problems caused by internet or device failures. Nothing in these terms limits any right you have under law that cannot be limited.',
        ],
      },
      {
        heading: 'Changes and governing law',
        paragraphs: [
          `We may update these terms and will post the new version here with a new date. This version was last updated on ${LAST_UPDATED}. These terms are governed by the laws of India, and the courts of Hyderabad, Telangana have jurisdiction.`,
        ],
      },
      {
        heading: 'Contact us',
        paragraphs: [`Questions about these terms: ${clinic.email} or ${clinic.phone}.`],
      },
    ],
  };
}
