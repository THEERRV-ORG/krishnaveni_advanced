import { handleCalendarRequest } from '../server/calendarEvents.js';

// Vercel Function at /api/calendar-event. Locally and in Docker, server.ts serves the same route.
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: 'Invalid request.' }, { status: 400 });
  }
  try {
    const { status, body: result } = await handleCalendarRequest(request.headers.get('authorization') ?? undefined, body);
    return Response.json(result, { status });
  } catch (err) {
    console.error('[calendar-event]', err);
    return Response.json({ message: 'The calendar could not be updated.' }, { status: 502 });
  }
}
