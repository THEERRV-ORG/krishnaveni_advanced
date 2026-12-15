import type { GoogleReview } from '../src/types.js';

// Reads the clinic's reviews straight from its Google Business Profile and keeps only the good ones:
// 4 stars or more, with written text. The clinic signs in once (scripts/google-calendar-auth.ts reviews);
// the refresh token it gets is kept in the server's environment. Plain REST calls, no Google library.

const MIN_RATING = 4;
const MAX_REVIEWS = 12;
const PAGE_SIZE = 50;
const MAX_PAGES = 3;

const FRESH_MS = 60 * 60_000; // reviews are re-read from Google at most once an hour
const RETRY_MS = 5 * 60_000; // after a failure, wait this long before asking Google again

export interface GoogleBusinessConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  /** "accounts/123" or empty to use the first account the sign-in can see. */
  account: string;
  /** "locations/456" or empty to use the account's first location. */
  location: string;
}

/** The Google settings, or null while the sign-in has not been done. */
export function googleBusinessConfig(): GoogleBusinessConfig | null {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_BUSINESS_REFRESH_TOKEN, GOOGLE_BUSINESS_ACCOUNT_ID, GOOGLE_BUSINESS_LOCATION_ID } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_BUSINESS_REFRESH_TOKEN) return null;
  const named = (prefix: string, value?: string) => {
    const v = (value ?? '').trim().replace(new RegExp(`^${prefix}/`), '');
    return v ? `${prefix}/${v}` : '';
  };
  return {
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    refreshToken: GOOGLE_BUSINESS_REFRESH_TOKEN,
    account: named('accounts', GOOGLE_BUSINESS_ACCOUNT_ID),
    location: named('locations', GOOGLE_BUSINESS_LOCATION_ID),
  };
}

let cachedToken: { value: string; expires: number } | null = null;

async function accessToken(cfg: GoogleBusinessConfig): Promise<string> {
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
    throw new Error(`Google sign-in failed (${data.error ?? res.status}). Run scripts/google-calendar-auth.ts reviews again.`);
  }
  cachedToken = { value: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return cachedToken.value;
}

async function googleGet<T>(cfg: GoogleBusinessConfig, url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${await accessToken(cfg)}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { status?: string; message?: string } };
    throw new Error(`Google Business Profile refused the request (${res.status} ${body.error?.status ?? ''}). ${body.error?.message ?? ''}`.trim());
  }
  return (await res.json()) as T;
}

// The account and location never change, so they are looked up once per server start.
let discovered: { account: string; location: string } | null = null;

async function resolveLocation(cfg: GoogleBusinessConfig): Promise<{ account: string; location: string }> {
  if (cfg.account && cfg.location) return { account: cfg.account, location: cfg.location };
  if (discovered) return discovered;

  let account = cfg.account;
  if (!account) {
    const accounts = await googleGet<{ accounts?: { name?: string }[] }>(cfg, 'https://mybusinessaccountmanagement.googleapis.com/v1/accounts');
    account = accounts.accounts?.find(a => a.name)?.name ?? '';
    if (!account) throw new Error('This Google sign-in does not manage any Business Profile account.');
  }
  let location = cfg.location;
  if (!location) {
    const locations = await googleGet<{ locations?: { name?: string }[] }>(
      cfg,
      `https://mybusinessbusinessinformation.googleapis.com/v1/${account}/locations?readMask=name&pageSize=10`,
    );
    location = locations.locations?.find(l => l.name)?.name ?? '';
    if (!location) throw new Error('This Google account has no Business Profile location.');
  }
  discovered = { account, location };
  return discovered;
}

interface RawReview {
  reviewId?: string;
  reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime?: string;
  updateTime?: string;
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

/** Google adds "(Translated by Google) ... (Original) ..." to reviews it translated: keep the original wording. */
export function cleanComment(comment: string): string {
  let text = comment.trim();
  const original = text.indexOf('(Original)');
  if (original !== -1) text = text.slice(original + '(Original)'.length);
  else text = text.replace(/^\(Translated by Google\)\s*/, '');
  return text.trim();
}

/** The reviews worth showing: 4 stars or more and some written text, newest first. */
export function pickGoodReviews(raw: RawReview[]): GoogleReview[] {
  const good: GoogleReview[] = [];
  for (const r of raw) {
    const rating = STARS[r.starRating ?? ''] ?? 0;
    const text = cleanComment(r.comment ?? '');
    if (!r.reviewId || rating < MIN_RATING || !text) continue;
    const anonymous = r.reviewer?.isAnonymous || !r.reviewer?.displayName;
    good.push({
      id: r.reviewId,
      name: anonymous ? 'A Google user' : r.reviewer!.displayName!,
      rating,
      text,
      photoUrl: anonymous ? undefined : r.reviewer?.profilePhotoUrl || undefined,
      date: r.updateTime || r.createTime || '',
    });
  }
  return good.slice(0, MAX_REVIEWS);
}

async function fetchGoodReviews(cfg: GoogleBusinessConfig): Promise<GoogleReview[]> {
  const { account, location } = await resolveLocation(cfg);
  const raw: RawReview[] = [];
  let pageToken = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ pageSize: String(PAGE_SIZE), orderBy: 'updateTime desc' });
    if (pageToken) params.set('pageToken', pageToken);
    const data = await googleGet<{ reviews?: RawReview[]; nextPageToken?: string }>(
      cfg,
      `https://mybusiness.googleapis.com/v4/${account}/${location}/reviews?${params}`,
    );
    raw.push(...(data.reviews ?? []));
    if (pickGoodReviews(raw).length >= MAX_REVIEWS || !data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return pickGoodReviews(raw);
}

let cache: { reviews: GoogleReview[]; until: number } | null = null;

/** The clinic's good Google reviews. Empty while Google is not set up or cannot be reached. */
export async function getGoogleReviews(): Promise<GoogleReview[]> {
  const cfg = googleBusinessConfig();
  if (!cfg) return [];
  if (cache && cache.until > Date.now()) return cache.reviews;
  try {
    const reviews = await fetchGoodReviews(cfg);
    cache = { reviews, until: Date.now() + FRESH_MS };
    return reviews;
  } catch (err) {
    console.error('[google-reviews]', err instanceof Error ? err.message : err);
    // Keep showing the last good list, and do not ask Google again straight away.
    cache = { reviews: cache?.reviews ?? [], until: Date.now() + RETRY_MS };
    return cache.reviews;
  }
}

/** Forgets what was read, so the next request asks Google again. For tests. */
export function resetGoogleReviewsCache(): void {
  cache = null;
  cachedToken = null;
  discovered = null;
}
