import { currentUser } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json(
        { status: 401, message: "Unauthorized: User not found" },
        { status: 401 }
      );
    }

    // Optional plan data from request body
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const requestedPlan = body?.plan || "PRO";
    // PRO plan in Razorpay Test Mode: ₹499 = 49900 paise
    const amount = requestedPlan === "PRO" ? 49900 : 49900;
    const currency = "INR";

    const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    // Simulated order if keys are missing or placeholder
    if (!keyId || !keySecret || keyId.includes("placeholder") || keySecret.includes("placeholder")) {
      const simulatedOrderId = `order_sim_${Date.now()}`;
      return NextResponse.json({
        status: 200,
        simulated: true,
        order: {
          id: simulatedOrderId,
          amount,
          currency,
          receipt: `rcpt_${user.id.slice(0, 8)}_${Date.now().toString().slice(-4)}`,
          notes: {
            clerkUserId: user.id,
            userEmail: user.emailAddresses[0]?.emailAddress || "",
            plan: requestedPlan,
          },
        },
        key: keyId || "rzp_test_simulated",
        user: {
          name: `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Opal Member",
          email: user.emailAddresses[0]?.emailAddress || "",
        },
      });
    }

    // Call official Razorpay Orders API
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const receipt = `rcpt_${user.id.slice(0, 8)}_${Date.now().toString().slice(-4)}`;

    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        currency,
        receipt,
        notes: {
          clerkUserId: user.id,
          userEmail: user.emailAddresses[0]?.emailAddress || "",
          plan: requestedPlan,
        },
      }),
    });

    const order = await response.json();

    if (order.id) {
      return NextResponse.json({
        status: 200,
        simulated: false,
        order,
        key: keyId,
        user: {
          name: `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Opal Member",
          email: user.emailAddresses[0]?.emailAddress || "",
        },
      });
    }

    console.error("🔴 Razorpay Order Creation API Failed:", order);
    return NextResponse.json(
      {
        status: 400,
        message: "Failed to generate Razorpay order",
        error: order,
      },
      { status: 400 }
    );
  } catch (error: any) {
    console.error("🔴 Razorpay Order API Error:", error);
    return NextResponse.json(
      { status: 500, message: error?.message || "Internal server error creating order" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
