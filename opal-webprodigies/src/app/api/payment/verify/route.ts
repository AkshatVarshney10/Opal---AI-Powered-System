import { client } from "@/lib/prisma";
import { currentUser } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json(
        { status: 401, success: false, message: "Unauthorized: User not found" },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, simulated } = body;

    // Validate required fields
    if (!simulated && (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature)) {
      return NextResponse.json(
        {
          status: 400,
          success: false,
          verified: false,
          message: "Missing required payment verification fields (order_id, payment_id, signature required)",
        },
        { status: 400 }
      );
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    // Developer simulated test mode with placeholder keys
    if (simulated && (!keySecret || keySecret.includes("placeholder"))) {
      await client.user.update({
        where: { clerkid: user.id },
        data: {
          subscription: {
            upsert: {
              create: {
                plan: "PRO",
                customerId: razorpay_payment_id || `sim_${Date.now()}`,
              },
              update: {
                plan: "PRO",
                customerId: razorpay_payment_id || `sim_${Date.now()}`,
                updatedAt: new Date(),
              },
            },
          },
        },
      });

      return NextResponse.json({
        status: 200,
        success: true,
        verified: true,
        subscriptionStatus: "ACTIVATED",
        plan: "PRO",
        message: "Upgraded to PRO Plan (Simulated Test Mode)!",
      });
    }

    if (!keySecret) {
      return NextResponse.json(
        { status: 500, success: false, message: "Server configuration error: Key secret not configured" },
        { status: 500 }
      );
    }

    // Cryptographic signature verification using HMAC-SHA256 in constant time
    const hmac = crypto.createHmac("sha256", keySecret);
    hmac.update(`${razorpay_order_id}|${razorpay_payment_id}`);
    const expectedSignature = hmac.digest("hex");

    const expectedBuffer = Buffer.from(expectedSignature, "utf8");
    const providedBuffer = Buffer.from(razorpay_signature, "utf8");

    const isSignatureValid =
      expectedBuffer.length === providedBuffer.length &&
      crypto.timingSafeEqual(expectedBuffer, providedBuffer);

    if (!isSignatureValid) {
      return NextResponse.json(
        {
          status: 400,
          success: false,
          verified: false,
          message: "Invalid payment signature verification failed",
        },
        { status: 400 }
      );
    }

    // Signature is cryptographically verified!
    // Check authoritative PostgreSQL database status for subscription activation via webhook
    const dbUser = await client.user.findUnique({
      where: { clerkid: user.id },
      select: {
        id: true,
        clerkid: true,
        subscription: {
          select: {
            plan: true,
            customerId: true,
            updatedAt: true,
          },
        },
      },
    });

    const isActivated = dbUser?.subscription?.plan === "PRO";

    if (isActivated) {
      return NextResponse.json({
        status: 200,
        success: true,
        verified: true,
        subscriptionStatus: "ACTIVATED",
        plan: "PRO",
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        message: "Payment verified and subscription activated! Welcome to Opal PRO 🎉",
      });
    }

    // Webhook has not arrived or is processing in background
    // Return pending confirmation state rather than falsely claiming activation
    return NextResponse.json({
      status: 200,
      success: true,
      verified: true,
      subscriptionStatus: "PENDING_WEBHOOK_CONFIRMATION",
      plan: "FREE",
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      message: "Payment received, confirming subscription...",
    });
  } catch (error: any) {
    console.error("🔴 Razorpay Verification Error:", error);
    return NextResponse.json(
      {
        status: 500,
        success: false,
        message: error?.message || "Internal server error during payment verification",
      },
      { status: 500 }
    );
  }
}
