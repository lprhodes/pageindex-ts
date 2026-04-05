import { NextRequest, NextResponse } from 'next/server';

const PASSWORD = process.env.APP_PASSWORD || 'diolog-now';

function isAuthenticated(request: NextRequest): boolean {
  // Check cookie (for page requests)
  const cookie = request.cookies.get('auth-token');
  if (cookie?.value === PASSWORD) return true;

  // Check header (for API requests from the client)
  const header = request.headers.get('x-auth-token');
  if (header === PASSWORD) return true;

  return false;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow login page and login API through
  if (pathname === '/login' || pathname === '/api/auth/login') return NextResponse.next();

  // Allow cron endpoint through (has its own auth via CRON_SECRET)
  if (pathname === '/api/cron/process') return NextResponse.next();

  // Allow upload route through (uses Vercel Blob callback + clientPayload auth)
  if (pathname === '/api/upload') return NextResponse.next();

  // Allow static assets
  if (pathname.startsWith('/_next') || pathname.startsWith('/favicon')) return NextResponse.next();

  if (!isAuthenticated(request)) {
    // API routes return 401
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    // Page routes redirect to login
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
