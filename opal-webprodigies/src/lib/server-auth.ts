import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export interface AuthVerificationResult {
  authorized: boolean;
  errorResponse?: NextResponse;
}

export type RequestWithHeaders = {
  headers: {
    get: (name: string) => string | null;
  };
};

/**
 * Reusable server-to-server internal API authentication verification.
 * Compares the provided internal key against OPAL_INTERNAL_API_SECRET
 * using constant-time timingSafeEqual to avoid timing side-channel attacks.
 */
export function verifyInternalApiAuth(
  req: NextRequest | Request | RequestWithHeaders
): AuthVerificationResult {
  const configuredSecret = process.env.OPAL_INTERNAL_API_SECRET;

  // Fail safely if secret is not configured in server environment
  if (!configuredSecret || configuredSecret.trim() === "") {
    console.error("🔴 Server-to-server secret [OPAL_INTERNAL_API_SECRET] is not configured on this host.");
    return {
      authorized: false,
      errorResponse: NextResponse.json(
        {
          status: 500,
          success: false,
          message: "Internal server error: Server authentication configuration missing",
        },
        { status: 500 }
      ),
    };
  }

  // Extract authentication token from custom headers or Bearer Authorization
  const providedSecret =
    req.headers.get("x-opal-internal-key") ||
    req.headers.get("x-internal-secret") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (!providedSecret || typeof providedSecret !== "string" || providedSecret.trim() === "") {
    return {
      authorized: false,
      errorResponse: NextResponse.json(
        {
          status: 401,
          success: false,
          message: "Unauthorized: Missing internal authorization credentials",
        },
        { status: 401 }
      ),
    };
  }

  try {
    const expectedBuffer = Buffer.from(configuredSecret.trim(), "utf8");
    const providedBuffer = Buffer.from(providedSecret.trim(), "utf8");

    // Constant-time comparison
    if (expectedBuffer.length !== providedBuffer.length) {
      return {
        authorized: false,
        errorResponse: NextResponse.json(
          {
            status: 401,
            success: false,
            message: "Unauthorized: Invalid authorization credentials",
          },
          { status: 401 }
        ),
      };
    }

    const isMatch = crypto.timingSafeEqual(expectedBuffer, providedBuffer);
    if (!isMatch) {
      return {
        authorized: false,
        errorResponse: NextResponse.json(
          {
            status: 401,
            success: false,
            message: "Unauthorized: Invalid authorization credentials",
          },
          { status: 401 }
        ),
      };
    }

    return { authorized: true };
  } catch (err: any) {
    return {
      authorized: false,
      errorResponse: NextResponse.json(
        {
          status: 401,
          success: false,
          message: "Unauthorized: Authentication verification failed",
        },
        { status: 401 }
      ),
    };
  }
}
