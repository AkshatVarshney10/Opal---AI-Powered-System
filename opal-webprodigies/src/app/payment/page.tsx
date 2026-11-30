"use client";

import React, { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CheckCircle2, AlertCircle, Clock, ArrowRight, RefreshCw, Zap, ShieldCheck } from "lucide-react";
import Link from "next/link";
import axios from "axios";
import PaymentButton from "@/components/global/payment-button";

export default function PaymentResultPage() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const statusParam = searchParams.get("status");
  const cancelParam = searchParams.get("cancel") === "true";
  const paymentId = searchParams.get("payment_id");

  const [loading, setLoading] = useState(true);
  const [isPro, setIsPro] = useState(false);
  const [pollCount, setPollCount] = useState(0);

  // Poll backend status to confirm webhook activation
  const checkSubscriptionStatus = async () => {
    try {
      const res = await axios.get("/api/payment/status");
      if (res.data?.status === 200) {
        if (res.data.isPro) {
          setIsPro(true);
          setLoading(false);
          return true;
        }
      }
    } catch (err) {
      console.error("Status check error:", err);
    }
    return false;
  };

  useEffect(() => {
    let interval: NodeJS.Timeout;

    const run = async () => {
      const active = await checkSubscriptionStatus();
      setLoading(false);

      // If in pending state or payment was just submitted, poll every 2.5s for up to 6 times
      if (!active && (statusParam === "pending" || statusParam === "success" || paymentId)) {
        interval = setInterval(async () => {
          setPollCount((prev) => {
            if (prev >= 6) {
              clearInterval(interval);
              return prev;
            }
            return prev + 1;
          });
          const confirmed = await checkSubscriptionStatus();
          if (confirmed) {
            clearInterval(interval);
          }
        }, 2500);
      }
    };

    run();

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [statusParam, paymentId]);

  // Case 1: Cancelled or Failed Checkout
  if (cancelParam || statusParam === "failed") {
    return (
      <div className="min-h-screen bg-[#0E0E0E] flex flex-col items-center justify-center p-4">
        <div className="bg-[#181818] border border-[#2A2A2A] rounded-2xl max-w-md w-full p-8 text-center shadow-2xl">
          <div className="h-16 w-16 bg-red-500/10 border border-red-500/20 rounded-full flex items-center justify-center mx-auto mb-5 text-red-400">
            <AlertCircle size={32} />
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Payment Cancelled or Failed</h2>
          <p className="text-sm text-[#A0A0A0] mb-6">
            Your transaction was not completed and you were not charged. You can retry your payment at any time.
          </p>
          <div className="flex flex-col gap-3">
            <PaymentButton
              text="Retry Upgrade to Pro (₹499)"
              className="w-full bg-gradient-to-r from-[#7928CA] to-[#FF0080] hover:opacity-90 text-white font-semibold py-2.5"
            />
            <Link href="/dashboard" className="w-full">
              <Button variant="outline" className="w-full border-[#333] hover:bg-[#252525] text-white">
                Back to Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Subscription Confirmed Active (PRO)
  if (isPro) {
    return (
      <div className="min-h-screen bg-[#0E0E0E] flex flex-col items-center justify-center p-4">
        <div className="bg-gradient-to-b from-[#1c1228] to-[#141414] border border-[#7928CA]/30 rounded-2xl max-w-lg w-full p-8 text-center shadow-2xl">
          <div className="h-20 w-20 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center mx-auto mb-6 text-emerald-400">
            <CheckCircle2 size={42} />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-semibold mb-4 border border-emerald-500/30">
            <ShieldCheck size={14} /> Subscription Verified & Active
          </div>
          <h1 className="text-3xl font-extrabold text-white mb-3">Welcome to Opal PRO! 🎉</h1>
          <p className="text-sm text-[#B0B0B0] mb-6 leading-relaxed">
            Your payment was successfully verified and your account has been upgraded. All Pro features are now unlocked.
          </p>

          <div className="bg-[#1E1E1E]/80 border border-[#2E2E2E] rounded-xl p-4 text-left mb-6 space-y-2 text-xs text-[#D0D0D0]">
            <div className="flex items-center gap-2">
              <Zap size={14} className="text-amber-400" />
              <span>1080p Full HD video recording with 60 FPS</span>
            </div>
            <div className="flex items-center gap-2">
              <Zap size={14} className="text-amber-400" />
              <span>Unlimited recording length without 5-minute cap</span>
            </div>
            <div className="flex items-center gap-2">
              <Zap size={14} className="text-amber-400" />
              <span>Automatic AI transcription, title generation & summaries</span>
            </div>
            <div className="flex items-center gap-2">
              <Zap size={14} className="text-amber-400" />
              <span>Unlimited team workspaces and collaboration invites</span>
            </div>
          </div>

          <Link href="/dashboard" className="block w-full">
            <Button className="w-full bg-gradient-to-r from-[#7928CA] to-[#FF0080] hover:opacity-95 text-white font-semibold py-3 flex items-center justify-center gap-2">
              <span>Go to Dashboard</span>
              <ArrowRight size={16} />
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  // Case 3: Pending Confirmation (Webhook In-Transit)
  return (
    <div className="min-h-screen bg-[#0E0E0E] flex flex-col items-center justify-center p-4">
      <div className="bg-[#181818] border border-[#2D2D2D] rounded-2xl max-w-md w-full p-8 text-center shadow-2xl">
        <div className="h-16 w-16 bg-amber-500/10 border border-amber-500/30 rounded-full flex items-center justify-center mx-auto mb-5 text-amber-400 animate-pulse">
          <Clock size={32} />
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-400 text-xs font-semibold mb-3 border border-amber-500/30">
          Confirming Subscription ⏳
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Payment Received</h2>
        <p className="text-sm text-[#A0A0A0] mb-6">
          We&apos;re verifying your transaction with Razorpay. This typically takes just a few seconds.
        </p>

        <div className="flex flex-col gap-3">
          <Button
            onClick={() => checkSubscriptionStatus()}
            className="w-full bg-[#7928CA] hover:bg-[#6821af] text-white font-semibold flex items-center justify-center gap-2"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            <span>Check Status Now</span>
          </Button>
          <Link href="/dashboard" className="w-full">
            <Button variant="outline" className="w-full border-[#333] hover:bg-[#252525] text-white">
              Continue to Dashboard
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
