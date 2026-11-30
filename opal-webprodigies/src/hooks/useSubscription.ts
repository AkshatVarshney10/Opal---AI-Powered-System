"use client";

import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

// Declare Razorpay on window
declare global {
  interface Window {
    Razorpay: any;
  }
}

/**
 * Loads the Razorpay Checkout script dynamically
 */
const loadRazorpayScript = () => {
  return new Promise<boolean>((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

export const useSubscription = () => {
  const [isProcessing, setIsProcessing] = useState(false);
  const router = useRouter();

  const onSubscribe = async (planOrEvent?: string | React.MouseEvent | any) => {
    if (isProcessing) return; // Prevent duplicate clicks
    setIsProcessing(true);

    const plan = typeof planOrEvent === "string" ? planOrEvent : "PRO";

    try {
      // Step 1: Create Order from backend
      const res = await axios.post("/api/payment", { plan });
      const data = res.data;

      if (data.status !== 200 || !data.order) {
        toast.error(data.message || "Failed to initiate payment. Please try again.");
        setIsProcessing(false);
        return;
      }

      // Step 2: Simulated test mode (offline mock / placeholder keys)
      if (data.simulated) {
        toast.info("Razorpay Test Mode: Simulating payment...");
        const verifyRes = await axios.post("/api/payment/verify", {
          razorpay_order_id: data.order.id,
          razorpay_payment_id: `pay_sim_${Date.now()}`,
          simulated: true,
        });

        if (verifyRes.data.status === 200) {
          toast.success("Upgraded to Opal PRO Plan! 🎉");
          router.push(`/payment?status=success&payment_id=sim_${Date.now()}`);
          router.refresh();
        } else {
          toast.error("Failed to upgrade subscription");
        }
        setIsProcessing(false);
        return;
      }

      // Step 3: Load Razorpay script & open test modal
      const isLoaded = await loadRazorpayScript();
      if (!isLoaded) {
        toast.error("Failed to load Razorpay payment gateway.");
        setIsProcessing(false);
        return;
      }

      const options = {
        key: data.key,
        amount: data.order.amount,
        currency: data.order.currency,
        name: "Opal Video SaaS",
        description: "Upgrade to PRO (1080p, Unlimited Video Length & AI)",
        image: "/opal-logo.svg",
        order_id: data.order.id,
        prefill: {
          name: data.user?.name || "",
          email: data.user?.email || "",
        },
        theme: {
          color: "#7928CA",
        },
        handler: async function (response: any) {
          try {
            const verifyRes = await axios.post("/api/payment/verify", {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            if (verifyRes.data.status === 200) {
              if (verifyRes.data.subscriptionStatus === "ACTIVATED") {
                toast.success("Payment verified! Welcome to Opal PRO 🎉");
                router.push(`/payment?status=success&payment_id=${response.razorpay_payment_id}`);
              } else {
                toast.info("Payment received, confirming subscription... ⏳");
                router.push(`/payment?status=pending&payment_id=${response.razorpay_payment_id}`);
              }
              router.refresh();
            } else {
              toast.error(verifyRes.data.message || "Payment verification failed.");
              router.push("/payment?status=failed");
            }
          } catch (err: any) {
            console.error("Verification error:", err);
            toast.error(err.response?.data?.message || "Payment verification error");
            router.push("/payment?status=failed");
          } finally {
            setIsProcessing(false);
          }
        },
        modal: {
          ondismiss: function () {
            toast.info("Payment checkout cancelled.");
            setIsProcessing(false);
          },
        },
      };

      const razorpay = new window.Razorpay(options);
      razorpay.on("payment.failed", function (response: any) {
        console.error("Razorpay payment failed:", response.error);
        toast.error(`Payment failed: ${response.error.description || "Transaction failed"}`);
        setIsProcessing(false);
        router.push("/payment?status=failed");
      });

      razorpay.open();
    } catch (error: any) {
      console.error("Payment flow error:", error);
      toast.error(error.response?.data?.message || "Failed to process payment");
      setIsProcessing(false);
    }
  };

  return { onSubscribe, isProcessing };
};
