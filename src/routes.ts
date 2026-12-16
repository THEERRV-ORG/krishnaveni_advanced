// Each section of the single page has its own URL. The element id equals the slug.
export interface SectionRoute {
  path: string;
  id: string;
  label: string;
}

export const SECTION_ROUTES: SectionRoute[] = [
  { path: '/', id: 'home', label: 'Home' },
  { path: '/track', id: 'home', label: 'Track Booking' },
  { path: '/about', id: 'about', label: 'About' },
  { path: '/conditions', id: 'conditions', label: 'Conditions' },
  { path: '/how-it-works', id: 'how-it-works', label: 'How it works' },
  { path: '/reviews', id: 'reviews', label: 'Reviews' },
  { path: '/faq', id: 'faq', label: 'FAQ' },
  { path: '/contact', id: 'contact', label: 'Contact' },
];

export function routeForPath(pathname: string): SectionRoute | undefined {
  const normalised = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return SECTION_ROUTES.find(route => route.path === normalised);
}

export function routeForId(id: string): SectionRoute | undefined {
  return SECTION_ROUTES.find(route => route.id === id);
}

// The legal pages are real pages of their own, not sections of the home page.
export interface LegalRoute {
  path: string;
  kind: 'privacy' | 'terms';
  label: string;
  title: string;
  description: string;
}

export const LEGAL_ROUTES: LegalRoute[] = [
  {
    path: '/privacy',
    kind: 'privacy',
    label: 'Privacy Policy',
    title: 'Privacy Policy | Krishnaveni Advanced Physiotherapy',
    description: 'What personal information Krishnaveni Advanced Physiotherapy collects when you book an online consultation, how it is used and who it is shared with.',
  },
  {
    path: '/terms',
    kind: 'terms',
    label: 'Terms & Conditions',
    title: 'Terms & Conditions | Krishnaveni Advanced Physiotherapy',
    description: 'The terms for using the Krishnaveni Advanced Physiotherapy website and booking an online physiotherapy consultation.',
  },
];

export function legalRouteForPath(pathname: string): LegalRoute | undefined {
  const normalised = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return LEGAL_ROUTES.find(route => route.path === normalised);
}
