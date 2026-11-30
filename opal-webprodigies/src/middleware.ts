import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const corsOptions = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-opal-internal-key, x-internal-secret, stripe-signature, x-razorpay-signature',
}

// Endpoints exempt from Clerk browser session requirement:
// - Internal server-to-server recording APIs (enforce OPAL_INTERNAL_API_SECRET)
// - External payment webhooks (enforce provider HMAC signature)
// - Public video preview API (enforces video visibility & privacy checks)
const isInternalOrWebhookRoute = createRouteMatcher([
  '/api/recording/(.*)/processing',
  '/api/recording/(.*)/complete',
  '/api/recording/(.*)/plan',
  '/api/payment/webhook',
  '/api/preview/(.*)',
  '/api/auth/(.*)',
  '/api/studio/(.*)',
])

// General protected routes that require an authenticated Clerk user session
const isProtectedRoutes = createRouteMatcher([
  '/dashboard(.*)',
  '/payment(.*)',
  '/api(.*)',
])

export default clerkMiddleware(async (auth, req: NextRequest) => {
  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return NextResponse.json({}, { 
      headers: corsOptions 
    })
  }

  // Allow server-to-server endpoints without Clerk session requirement
  // (Endpoint route handlers enforce verifyInternalApiAuth / webhook signature verification)
  if (isInternalOrWebhookRoute(req)) {
    const response = NextResponse.next()
    Object.entries(corsOptions).forEach(([key, value]) => {
      response.headers.set(key, value)
    })
    return response
  }

  // Enforce Clerk authentication for all other protected user routes & APIs
  if (isProtectedRoutes(req)) {
    await auth.protect()
  }

  // Handle normal requests
  const response = NextResponse.next()

  Object.entries(corsOptions).forEach(([key, value]) => {
    response.headers.set(key, value)
  })

  return response
})

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
}
