import { cn } from '@/lib/utils'
import Link from 'next/link'
import React from 'react'

type Props = {
    icon: React.ReactNode
    title: string
    href: string
    selected: boolean
    badge?: number | string
}

const SidebarItem = ({icon, href, selected, title, badge}: Props) => {
  const showBadge = Boolean(badge && (typeof badge === "number" ? badge > 0 : true));
  return (
    <li className="cursor-pointer my-[5px]">
        <Link className={cn("flex items-center justify-between group rounded-lg hover:bg-[#1D1D1D] px-2",
            selected ? "bg-[#1D1D1D]" : ""
        )}
        href={href}>
            <div className="flex items-center gap-2 transition-all p-[5px] cursor-pointer">
                {icon}
                <span className={cn("font-medium group-hover:text-[#9D9D9D] transition-all truncate w-28",selected ? "text-[#9D9D9D]" : "text-[#545454]")}>
                    {title}
                </span>
            </div>
            {showBadge && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 text-white min-w-[18px] text-center shadow-md animate-pulse">
                    {badge}
                </span>
            )}
        </Link>
    </li>
  )
}

export default SidebarItem