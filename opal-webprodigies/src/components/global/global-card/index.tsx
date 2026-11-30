import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import React from 'react'

type Props = {
    title: string
    description: string
    children?: React.ReactNode
    footer?: React.ReactNode
}

const GlobalCard = ({title,description,children,footer}: Props) => {
  return (
    <Card className="bg-transparent mt-1 border-none shadow-none">
        <CardHeader className="p-0 pb-2">
            <CardTitle className="text-[#BDBDBD] text-sm font-semibold">
                {title}
            </CardTitle>
            <CardDescription className="text-[#707070] text-xs leading-relaxed">
                {description}
            </CardDescription>
        </CardHeader>
        {children && <div className="p-0 py-2">{children}</div>}
        {footer && <CardFooter className="p-0 pt-2 flex justify-center w-full">{footer}</CardFooter>}
    </Card>
  )
}

export default GlobalCard
