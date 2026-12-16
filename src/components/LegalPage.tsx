import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { FALLBACK_CONTENT, getSiteContent } from '../lib/data';
import { LEGAL_ROUTES, type LegalRoute } from '../routes';
import { LAST_UPDATED, privacyPolicy, termsAndConditions } from '../lib/legalContent';

interface LegalPageProps {
  route: LegalRoute;
}

const linkClass = 'text-primary font-semibold underline underline-offset-4 hover:text-primary-deep';

export const LegalPage: React.FC<LegalPageProps> = ({ route }) => {
  const [clinic, setClinic] = useState(FALLBACK_CONTENT.clinic);

  useEffect(() => {
    document.title = route.title;
    window.scrollTo({ top: 0 });
  }, [route]);

  // Use the contact details the clinic has set in the admin screen, if they can be loaded.
  useEffect(() => {
    getSiteContent()
      .then(content => setClinic(content.clinic))
      .catch(() => {});
  }, []);

  const doc = route.kind === 'privacy' ? privacyPolicy(clinic) : termsAndConditions(clinic);
  const other = LEGAL_ROUTES.find(r => r.kind !== route.kind)!;

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      <header className="bg-primary-deep text-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-3">
            <span className="w-10 h-10 shrink-0 rounded-full bg-white flex items-center justify-center">
              <img src="/logo-mark.png" alt="" width={32} height={32} className="w-8 h-8 object-contain" />
            </span>
            <span className="font-serif text-lg leading-tight">Krishnaveni Advanced</span>
          </a>
          <a href="/" className="inline-flex items-center gap-1.5 text-sm text-paper/85 hover:text-white transition-colors">
            <ArrowLeft className="w-4 h-4" aria-hidden />
            Back to website
          </a>
        </div>
      </header>

      <main className="flex-1">
        <article className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <span className="band mb-5" />
          <h1 className="text-3xl sm:text-4xl text-ink">{doc.title}</h1>
          <p className="mt-2 text-sm text-ink-mute">Last updated {LAST_UPDATED}</p>
          <p className="mt-6 text-lg leading-relaxed text-ink-soft">{doc.intro}</p>

          {doc.sections.map(section => (
            <section key={section.heading} className="mt-10">
              <h2 className="text-xl sm:text-2xl text-ink">{section.heading}</h2>
              {section.paragraphs?.map(text => (
                <p key={text} className="mt-3 leading-relaxed text-ink">{text}</p>
              ))}
              {section.bullets && (
                <ul className="mt-3 space-y-2 text-ink">
                  {section.bullets.map(item => (
                    <li key={item} className="flex gap-3 leading-relaxed">
                      <span aria-hidden className="mt-2.5 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
              {route.kind === 'terms' && section.heading === 'Your information' && (
                <p className="mt-3">
                  <a href="/privacy" className={linkClass}>Read the Privacy Policy</a>
                </p>
              )}
            </section>
          ))}
        </article>
      </main>

      <footer className="border-t border-line">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-sm text-ink-soft">
          <p>© {new Date().getFullYear()} {clinic.name}</p>
          <nav aria-label="Legal" className="flex gap-5">
            <a href={other.path} className={linkClass}>{other.label}</a>
            <a href="/" className={linkClass}>Home</a>
          </nav>
        </div>
      </footer>
    </div>
  );
};
