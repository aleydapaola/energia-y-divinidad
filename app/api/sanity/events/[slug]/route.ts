import { NextRequest, NextResponse } from 'next/server'

import { withEventAvailability } from '@/lib/events/capacity'
import { prisma } from '@/lib/prisma'
import { getEventBySlug } from '@/lib/sanity/queries/events'
import { getInstallmentOfferConfig } from '@/lib/services/installment-config'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const event = await getEventBySlug(slug)

    if (!event) {
      return NextResponse.json(
        { error: 'Evento no encontrado' },
        { status: 404 }
      )
    }

    const [[current], installments] = await Promise.all([
      withEventAvailability(prisma, [event]),
      getInstallmentOfferConfig('event', event._id),
    ])
    return NextResponse.json(
      { ...current, installments },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('Error fetching event:', error)
    return NextResponse.json(
      { error: 'Error al obtener el evento' },
      { status: 500 }
    )
  }
}
