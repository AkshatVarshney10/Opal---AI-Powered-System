import { client } from "@/lib/prisma";
import { verifyInternalApiAuth } from "@/lib/server-auth";
import { NextRequest, NextResponse } from "next/server";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  // 1. Verify internal server-to-server authentication
  const auth = verifyInternalApiAuth(req);
  if (!auth.authorized) {
    return auth.errorResponse;
  }

  // 2. Validate URL Parameters (userId)
  const resolvedParams = await Promise.resolve(params);
  const rawUserId = resolvedParams?.id;

  if (!rawUserId || typeof rawUserId !== "string" || rawUserId.trim() === "") {
    return NextResponse.json(
      { status: 400, message: "Bad Request: Missing or invalid user id in route parameter" },
      { status: 400 }
    );
  }

  const userId = rawUserId.trim();

  try {
    // 3. Resolve user in PostgreSQL via Prisma (by DB UUID or Clerk ID)
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);

    const user = await client.user.findFirst({
      where: isUuid
        ? { OR: [{ id: userId }, { clerkid: userId }] }
        : { clerkid: userId },
      select: {
        id: true,
        clerkid: true,
        email: true,
        subscription: {
          select: {
            plan: true,
            customerId: true,
            updatedAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { status: 404, message: `User not found for identifier: ${userId}` },
        { status: 404 }
      );
    }

    // 4. Centralized plan check & expiration evaluation
    const rawPlan = user.subscription?.plan || "FREE";
    let effectivePlan: "PRO" | "FREE" = "FREE";

    if (rawPlan === "PRO") {
      // Check expiration: If subscription updatedAt is older than 35 days without renewal, treat as expired
      const lastUpdated = user.subscription?.updatedAt
        ? new Date(user.subscription.updatedAt).getTime()
        : 0;
      const thirtyFiveDaysAgo = Date.now() - 35 * 24 * 60 * 60 * 1000;

      if (lastUpdated > 0 && lastUpdated < thirtyFiveDaysAgo) {
        console.warn(`⚠️ User ${userId} PRO subscription expired. Falling back to FREE plan.`);
        effectivePlan = "FREE";
      } else {
        effectivePlan = "PRO";
      }
    }

    const isPro = effectivePlan === "PRO";

    return NextResponse.json({
      status: 200,
      userId: user.id,
      clerkid: user.clerkid,
      email: user.email,
      plan: effectivePlan,
      isPro,
      maxDurationSeconds: isPro ? null : 300, // Free: 5 min (300s), Pro: Unlimited
      maxResolution: isPro ? "1080p" : "720p",
      maxDimensions: isPro ? { width: 1920, height: 1080 } : { width: 1280, height: 720 },
    });
  } catch (error: any) {
    console.error("🔴 Error fetching user plan:", error);
    return NextResponse.json(
      { status: 500, message: error?.message || "Failed to retrieve user subscription plan" },
      { status: 500 }
    );
  }
}

