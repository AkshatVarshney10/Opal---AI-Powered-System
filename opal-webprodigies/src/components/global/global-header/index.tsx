"use client"
import { WorkSpace } from '@prisma/client'
import { usePathname } from 'next/navigation'
import React from 'react'

type Props = {
    workspace: WorkSpace
}

const GlobalHeader = ({workspace}: Props) => {
    const fullPath = usePathname() || ''
    const pathPart = workspace?.id ? fullPath.split(`/dashboard/${workspace.id}`)[1] : ''
    const pathName = pathPart || ''

  return (
    <article className="flex flex-col gap-2">
        <span className="text-[#707070] text-xs">
            {pathName.includes('video')
              ? ""
              : pathName.includes('home')
              ? `${(workspace?.name || 'WORKSPACE').toLocaleUpperCase()} OVERVIEW`
              : (workspace?.type ? workspace.type.toLocaleUpperCase() : "PERSONAL")}
        </span>
        <h1 className="text-4xl font-bold">
            { pathName && pathName.includes('home')
            ? "Workspace Overview"
            : pathName && !pathName.includes('folder') && !pathName.includes('video')
            ? pathName.charAt(1).toUpperCase() + pathName.slice(2).toLowerCase()
            : pathName.includes('video')
            ? ""
            : "My Library" }
        </h1>
    </article>
  )
}

export default GlobalHeader
