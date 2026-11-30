import { getPaymentInfo } from '@/actions/user'
import React from 'react'
import PaymentButton from '@/components/global/payment-button'
import { Check, ShieldCheck, Zap } from 'lucide-react'

type Props = {}

const BillingPage = async (props: Props) => {
    const payment = await getPaymentInfo();
    const isPro = payment.data?.subscription?.plan === 'PRO';

    return (
        <div className="flex flex-col gap-y-8 max-w-4xl">
            {/* Current Plan Overview Card */}
            <div className="bg-[#1D1D1D] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 p-6 rounded-xl border border-[#2d2d2d]">
                <div>
                    <div className="flex items-center gap-2">
                        <h2 className="text-xl sm:text-2xl font-bold text-white">Current Plan</h2>
                        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${isPro ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" : "bg-purple-500/20 text-purple-400 border border-purple-500/30"}`}>
                            {payment.data?.subscription?.plan || 'FREE'}
                        </span>
                    </div>
                    <p className="text-[#9D9D9D] text-xs sm:text-sm mt-1">Manage your subscription and tier limits</p>
                </div>
                <div className="text-left sm:text-right">
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
                        {isPro ? '₹499' : '₹0'}
                        <span className="text-xs sm:text-sm font-normal text-[#888]">/month</span>
                    </h3>
                    <p className="text-xs text-emerald-400 flex items-center sm:justify-end gap-1 mt-0.5">
                        <ShieldCheck size={14} /> Active & Verified
                    </p>
                </div>
            </div>

            {/* Plan Upgrade & Comparison */}
            {!isPro ? (
                <div className="bg-gradient-to-br from-[#1a1024] to-[#121212] p-6 rounded-xl border border-[#7928CA]/30 flex flex-col gap-y-6">
                    <div className="flex items-center gap-2">
                        <Zap className="text-amber-400" size={20} />
                        <h3 className="text-lg sm:text-xl font-bold text-white">Unlock Opal PRO</h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm text-[#ccc]">
                        <div className="flex items-center gap-2">
                            <Check className="text-emerald-400" size={16} />
                            <span>1080p Full HD desktop recording</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Check className="text-emerald-400" size={16} />
                            <span>Unlimited recording length (exceeds 5-min cap)</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Check className="text-emerald-400" size={16} />
                            <span>Full speech-to-text AI transcription</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Check className="text-emerald-400" size={16} />
                            <span>Automatic smart titles & summaries</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Check className="text-emerald-400" size={16} />
                            <span>Unlimited team workspaces & invites</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Check className="text-emerald-400" size={16} />
                            <span>First-view outreach email with thumbnail</span>
                        </div>
                    </div>
                    <div className="pt-2">
                        <PaymentButton text="Upgrade with Razorpay Test Mode (₹499)" className="w-full sm:w-auto px-8 py-2.5 bg-gradient-to-r from-[#7928CA] to-[#FF0080] hover:opacity-95 text-white" />
                    </div>
                </div>
            ) : (
                <div className="bg-[#171717] p-6 rounded-xl border border-[#2d2d2d] flex items-center justify-between">
                    <div>
                        <h4 className="text-base font-semibold text-white">You are on the PRO plan</h4>
                        <p className="text-xs text-[#888] mt-1">Enjoy unlimited 1080p recording, AI transcripts, and workspaces.</p>
                    </div>
                    <span className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        Pro Benefits Unlocked
                    </span>
                </div>
            )}
        </div>
    )
}

export default BillingPage
