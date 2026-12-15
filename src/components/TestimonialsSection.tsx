import React, { useEffect, useState } from 'react';
import { whatsappLink } from '../utils/whatsapp';
import { getGoogleReviews } from '../lib/data';
import type { GoogleReview } from '../types';

interface TestimonialsSectionProps {
  whatsapp: string;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="text-amber-500 tracking-wide">
      {'★'.repeat(rating)}
      <span className="text-black/15">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}

function monthYear(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export const TestimonialsSection: React.FC<TestimonialsSectionProps> = ({ whatsapp }) => {
  const [reviews, setReviews] = useState<GoogleReview[]>([]);

  // Only the clinic's good Google reviews arrive here: the server drops anything under 4 stars or without text.
  useEffect(() => {
    let live = true;
    getGoogleReviews().then(list => {
      if (live) setReviews(list);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <section id="reviews" className="py-16 sm:py-24 bg-paper-deep/60 border-y border-line scroll-mt-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <span className="band mb-5" />
        <h2 className="text-3xl sm:text-4xl text-ink">From patients</h2>
        {reviews.length > 0 && <p className="mt-3 text-ink-soft">Reviews from our Google Business Profile.</p>}
      </div>

      {reviews.length > 0 && (
        <ul className="mt-12 max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {reviews.map(review => (
            <li key={review.id} className="bg-white/80 border border-black/5 rounded-md p-6 flex flex-col">
              <Stars rating={review.rating} />
              <p className="mt-3 text-ink leading-relaxed whitespace-pre-line">{review.text}</p>
              <div className="mt-5 pt-4 border-t border-black/5 flex items-center gap-3">
                {review.photoUrl ? (
                  <img
                    src={review.photoUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="w-10 h-10 rounded-full object-cover"
                  />
                ) : (
                  <span aria-hidden className="w-10 h-10 rounded-full bg-primary-wash text-primary font-semibold flex items-center justify-center">
                    {review.name.charAt(0).toUpperCase()}
                  </span>
                )}
                <div>
                  <p className="text-ink font-semibold leading-tight">{review.name}</p>
                  <p className="text-sm text-ink-soft">{monthYear(review.date)} · Google</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <p className="mt-10 text-ink-soft">
          Treated by Dr. Tejaswini ?{' '}
          <a
            href={whatsappLink(whatsapp, 'Hello Dr. Tejaswini, I would like to share feedback about my treatment.')}
            target="_blank"
            rel="noreferrer"
            className="text-primary font-semibold underline underline-offset-4"
          >
            Send your feedback on WhatsApp
          </a>
          .
        </p>
      </div>
    </section>
  );
};
