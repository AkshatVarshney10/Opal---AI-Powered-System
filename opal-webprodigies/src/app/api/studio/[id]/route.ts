import { client } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const resolvedParams = await Promise.resolve(params)
    const id = resolvedParams?.id

    if (!id) {
      return NextResponse.json(
        { status: 400, message: 'Missing user id' },
        { status: 400 }
      )
    }

    const body = await req.json()

    // Upsert the media/studio settings for this user
    await client.media.upsert({
      where: {
        userId: id,
      },
      create: {
        userId: id,
        screen: body.screen || null,
        mic: body.audio || null,
        preset: body.preset || 'SD',
      },
      update: {
        screen: body.screen,
        mic: body.audio,
        preset: body.preset,
      },
    })

    return NextResponse.json({ status: 200, message: 'Studio updated!' })
  } catch (error) {
    console.error('ERROR in /api/studio/[id]:', error)
    return NextResponse.json(
      {
        status: 500,
        message: 'Oops! something went wrong',
        error: String(error),
      },
      { status: 500 }
    )
  }
}
