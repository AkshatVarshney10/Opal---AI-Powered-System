import { client } from "@/lib/prisma";
import { currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json(
        { status: 401, message: "Unauthorized: User not found" },
        { status: 401 }
      );
    }

    const dbUser = await client.user.findUnique({
      where: { clerkid: user.id },
      select: {
        id: true,
        clerkid: true,
        email: true,
        subscription: {
          select: {
            id: true,
            plan: true,
            customerId: true,
            updatedAt: true,
            createdAt: true,
          },
        },
      },
    });

    const plan = dbUser?.subscription?.plan || "FREE";
    const isPro = plan === "PRO";

    return NextResponse.json({
      status: 200,
      plan,
      isPro,
      customerId: dbUser?.subscription?.customerId || null,
      updatedAt: dbUser?.subscription?.updatedAt || null,
    });
  } catch (error: any) {
    console.error("🔴 Error fetching payment status:", error);
    return NextResponse.json(
      { status: 500, message: error?.message || "Failed to fetch payment status" },
      { status: 500 }
    );
  }
}

