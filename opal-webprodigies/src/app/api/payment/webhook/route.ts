import { client } from "@/lib/prisma";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

// In-memory idempotency cache for Razorpay webhook event IDs (24-hour retention)
const processedEvents = new Map<string, { timestamp: number; clerkUserId?: string }>();
const inFlightEvents = new Set<string>();

// Periodic cleanup of events older than 24 hours
setInterval(() => {
  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
  for (const [id, data] of processedEvents.entries()) {
    if (data.timestamp < oneDayAgo) {
      processedEvents.delete(id);
    }
  }
}, 60 * 60 * 1000).unref?.();

/**
 * Verifies Razorpay Webhook Signature using HMAC SHA256 in constant time.
 */
function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string,
  secret: string
): boolean {
  try {
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");

    const expectedBuffer = Buffer.from(expected, "utf8");
    const providedBuffer = Buffer.from(signature, "utf8");

    if (expectedBuffer.length !== providedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  let eventId = "";
  try {
    // 1. Read raw request body before parsing JSON
    const rawBody = await req.text();

    if (!rawBody || rawBody.trim() === "") {
      return NextResponse.json(
        { status: 400, message: "Bad Request: Empty webhook payload" },
        { status: 400 }
      );
    }

    // 2. Read X-Razorpay-Signature header
    const razorpaySignature = req.headers.get("x-razorpay-signature");

    if (!razorpaySignature) {
      return NextResponse.json(
        {
          status: 401,
          message: "Unauthorized: Missing x-razorpay-signature header",
        },
        { status: 401 }
      );
    }

    // 3. Verify signature using HMAC-SHA256 and the Razorpay webhook secret
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;

    if (!webhookSecret || webhookSecret.trim() === "") {
      console.error("🔴 RAZORPAY_WEBHOOK_SECRET is not configured on this host.");
      return NextResponse.json(
        { status: 500, message: "Server configuration error: Webhook secret not configured" },
        { status: 500 }
      );
    }

    const isValid = verifyRazorpayWebhookSignature(rawBody, razorpaySignature, webhookSecret);

    if (!isValid) {
      return NextResponse.json(
        { status: 400, message: "Invalid Razorpay webhook signature" },
        { status: 400 }
      );
    }

    // 4. Parse cryptographically verified JSON body
    let event: any;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { status: 400, message: "Bad Request: Webhook payload is not valid JSON" },
        { status: 400 }
      );
    }

    // 5. Idempotency Check: Extract event ID from header or payload
    eventId =
      req.headers.get("x-razorpay-event-id") ||
      event.event_id ||
      event.id ||
      event.payload?.payment?.entity?.id ||
      "";

    if (eventId) {
      if (processedEvents.has(eventId)) {
        return NextResponse.json({
          status: 200,
          received: true,
          duplicate: true,
          message: "Webhook event already processed (idempotent)",
        });
      }

      if (inFlightEvents.has(eventId)) {
        return NextResponse.json({
          status: 200,
          received: true,
          duplicate: true,
          message: "Webhook event currently processing in another request (idempotent)",
        });
      }

      inFlightEvents.add(eventId);
    }

    // 6. Handle specific Razorpay events
    const eventType = event.event;

    // Handle payment failed event: must NOT activate plan
    if (eventType === "payment.failed") {
      console.log(`ℹ️ Razorpay payment.failed received: ${event.payload?.payment?.entity?.id}`);
      return NextResponse.json({
        status: 200,
        received: true,
        activated: false,
        message: "Payment failed event acknowledged without subscription activation",
      });
    }

    // Handle successful payment events: order.paid or payment.captured
    if (eventType === "order.paid" || eventType === "payment.captured") {
      const paymentEntity = event.payload?.payment?.entity || {};
      const orderEntity = event.payload?.order?.entity || {};

      const paymentId = paymentEntity.id || `pay_${Date.now()}`;
      const orderId = paymentEntity.order_id || orderEntity.id || "";
      const amount = paymentEntity.amount ?? orderEntity.amount_paid ?? orderEntity.amount;
      const currency = (paymentEntity.currency || orderEntity.currency || "INR").toUpperCase();
      const status = paymentEntity.status || orderEntity.status || "";

      const notes = paymentEntity.notes || orderEntity.notes || {};
      const clerkUserId = notes.clerkUserId || notes.userId || "";
      const plan = notes.plan || "PRO";

      // Validate payment amount (PRO plan is ₹499 = 49900 paise in test mode)
      if (typeof amount === "number" && amount < 49900) {
        console.warn(`🔴 Payment amount too low: ${amount} paise`);
        return NextResponse.json(
          { status: 400, message: "Payment amount does not meet required plan price" },
          { status: 400 }
        );
      }

      // Validate currency: must be INR
      if (currency !== "INR") {
        console.warn(`🔴 Payment currency invalid: ${currency}`);
        return NextResponse.json(
          { status: 400, message: "Invalid payment currency" },
          { status: 400 }
        );
      }

      // Validate payment status
      const validStatuses = ["captured", "paid"];
      if (status && !validStatuses.includes(status.toLowerCase())) {
        console.warn(`🔴 Payment status not completed: ${status}`);
        return NextResponse.json(
          { status: 200, message: `Payment status '${status}' ignored` },
          { status: 200 }
        );
      }

      // Identify the correct user using trusted server-side order metadata
      if (!clerkUserId) {
        console.warn("🔴 Missing clerkUserId in payment metadata notes");
        return NextResponse.json(
          { status: 400, message: "Missing clerkUserId in payment notes" },
          { status: 400 }
        );
      }

      // Fetch user from PostgreSQL through Prisma
      const user = await client.user.findUnique({
        where: { clerkid: clerkUserId },
        select: {
          id: true,
          clerkid: true,
          subscription: {
            select: {
              id: true,
              plan: true,
              customerId: true,
            },
          },
        },
      });

      if (!user) {
        console.warn(`🔴 User not found for clerkid: ${clerkUserId}`);
        return NextResponse.json(
          { status: 404, message: `User not found with clerkid: ${clerkUserId}` },
          { status: 404 }
        );
      }

      // Idempotency check: if user is already PRO with this paymentId, don't repeat
      if (user.subscription?.plan === "PRO" && user.subscription?.customerId === paymentId) {
        return NextResponse.json({
          status: 200,
          received: true,
          duplicate: true,
          message: "Subscription already active for this payment",
        });
      }

      // Update user subscription in PostgreSQL through Prisma
      await client.user.update({
        where: { clerkid: clerkUserId },
        data: {
          subscription: {
            upsert: {
              create: {
                plan: "PRO",
                customerId: paymentId,
              },
              update: {
                plan: "PRO",
                customerId: paymentId,
                updatedAt: new Date(),
              },
            },
          },
        },
      });

      console.log(`✅ Subscription activated for user ${clerkUserId} (Payment: ${paymentId}, Plan: ${plan})`);

      return NextResponse.json({
        status: 200,
        received: true,
        provider: "Razorpay",
        event: eventType,
        subscriptionUpdated: true,
        plan: "PRO",
        clerkUserId,
        paymentId,
        orderId,
      });
    }

    // Default response for unhandled events
    return NextResponse.json({
      status: 200,
      received: true,
      provider: "Razorpay",
      event: eventType || "unknown",
      message: "Event received and acknowledged",
    });
  } catch (error: any) {
    console.error("🔴 Error processing Razorpay payment webhook:", error?.message || error);
    return NextResponse.json(
      { status: 500, message: "Internal server error processing webhook" },
      { status: 500 }
    );
  } finally {
    if (eventId) {
      inFlightEvents.delete(eventId);
      processedEvents.set(eventId, { timestamp: Date.now() });
    }
  }
}
