"use client";

import { Button } from "@/components/ui/button";
import React from "react";
import Loader from "../loader";
import { useSubscription } from "@/hooks/useSubscription";
import { Sparkles } from "lucide-react";

type Props = {
  className?: string;
  variant?: "default" | "secondary" | "outline";
  text?: string;
  plan?: string;
};

const PaymentButton = ({
  className,
  variant = "default",
  text = "Upgrade to Pro (₹499)",
  plan = "PRO",
}: Props) => {
  const { onSubscribe, isProcessing } = useSubscription();

  return (
    <Button
      className={`text-[11px] font-semibold flex items-center justify-center gap-1 px-2 py-2 w-full rounded-lg transition-all overflow-hidden ${
        className || ""
      }`}
      variant={variant}
      onClick={() => onSubscribe(plan)}
      disabled={isProcessing}
    >
      <Loader color="#fff" state={isProcessing}>
        <div className="flex items-center justify-center gap-1 w-full overflow-hidden">
          <Sparkles size={13} className="text-yellow-400 shrink-0" />
          <span className="truncate">{text}</span>
        </div>
      </Loader>
    </Button>
  );
};

export default PaymentButton;
