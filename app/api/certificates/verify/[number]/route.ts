import { NextRequest, NextResponse } from 'next/server'

import { auth } from '@/lib/auth'
import { verifyCertificate } from '@/lib/certificates'

export const dynamic = "force-dynamic"

function certificateResponse(body: unknown, init: ResponseInit = {}) {
  return NextResponse.json(body, { ...init, headers: { "Cache-Control": "private, no-store" } })
}

/**
 * GET /api/certificates/verify/[number]
 * Verifica la autenticidad de un certificado (endpoint público)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ number: string }> }
) {
  try {
    const { number: certificateNumber } = await params

    if (!certificateNumber) {
      return certificateResponse({ error: 'Número de certificado requerido' }, { status: 400 })
    }

    // Verify certificate
    const session = await auth()
    const result = await verifyCertificate(certificateNumber, session?.user?.id)

    if (!result.certificate) {
      return certificateResponse({
        valid: false,
        message: 'Certificado no encontrado. Verifica que el número sea correcto.',
      })
    }

    if (result.expired) {
      return certificateResponse({
        valid: false,
        expired: true,
        message: 'Este certificado ha expirado.',
        certificate: {
          studentName: result.certificate.studentName,
          courseName: result.certificate.courseName,
          issuedAt: result.certificate.issuedAt,
          validUntil: result.certificate.validUntil,
        },
      })
    }

    return certificateResponse({
      valid: true,
      message: 'Certificado válido y verificado.',
      certificate: {
        studentName: result.certificate.studentName,
        courseName: result.certificate.courseName,
        issuedAt: result.certificate.issuedAt,
        validUntil: result.certificate.validUntil,
        courseHours: result.certificate.courseHours,
      },
    })
  } catch (error) {
    console.error('Error verifying certificate:', error)
    return certificateResponse({ error: 'Error al verificar el certificado' }, { status: 500 })
  }
}
