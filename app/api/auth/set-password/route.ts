import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import {
  composeUserFullName,
  hasMissingUserName,
  isValidUserName,
  normalizeUserName,
  USER_FULL_NAME_PARTS_ERROR,
  USER_NAME_ERROR,
} from "@/lib/user-names";

/**
 * POST /api/auth/set-password
 * Permite a usuarios de guest checkout establecer su contraseña
 * También verifica el email automáticamente y completa nombre si falta
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const firstName = typeof body?.firstName === "string" ? body.firstName : undefined;
    const lastName = typeof body?.lastName === "string" ? body.lastName : undefined;
    const rawName = typeof body?.name === "string" ? body.name : undefined;

    if (!token || !password) {
      return NextResponse.json({ error: "Token y contraseña son requeridos" }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "La contraseña debe tener al menos 8 caracteres" },
        { status: 400 }
      );
    }

    // Buscar token válido
    const verificationToken = await prisma.verificationToken.findFirst({
      where: {
        token,
        expires: { gt: new Date() },
      },
    });

    if (!verificationToken) {
      return NextResponse.json({ error: "Token inválido o expirado" }, { status: 400 });
    }

    // Buscar usuario por email
    const user = await prisma.user.findUnique({
      where: { email: verificationToken.identifier },
    });

    if (!user) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    if (user.deletedAt) {
      return NextResponse.json({ error: "Esta cuenta ya no está activa" }, { status: 400 });
    }

    let resolvedName: string | undefined;
    if (hasMissingUserName(user.name)) {
      if (firstName !== undefined || lastName !== undefined) {
        const composed = composeUserFullName(firstName ?? "", lastName ?? "");
        if (!composed) {
          return NextResponse.json({ error: USER_FULL_NAME_PARTS_ERROR }, { status: 400 });
        }
        resolvedName = composed;
      } else if (rawName !== undefined) {
        if (!isValidUserName(rawName)) {
          return NextResponse.json({ error: USER_NAME_ERROR }, { status: 400 });
        }
        resolvedName = normalizeUserName(rawName);
      } else {
        return NextResponse.json({ error: USER_FULL_NAME_PARTS_ERROR }, { status: 400 });
      }
    }

    // Hash de la nueva contraseña
    const hashedPassword = await bcrypt.hash(password, 12);

    // Actualizar usuario con contraseña, verificar email y guardar nombre si faltaba
    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        emailVerified: new Date(),
        ...(resolvedName ? { name: resolvedName } : {}),
      },
    });

    // Eliminar token usado
    await prisma.verificationToken.delete({
      where: {
        identifier_token: {
          identifier: verificationToken.identifier,
          token: verificationToken.token,
        },
      },
    });

    return NextResponse.json({
      success: true,
      message: "Contraseña establecida correctamente. Ya puedes iniciar sesión.",
    });
  } catch (error) {
    console.error("Error setting password:", error);
    return NextResponse.json({ error: "Error al establecer contraseña" }, { status: 500 });
  }
}

/**
 * GET /api/auth/set-password?token=xxx
 * Valida si un token es válido antes de mostrar el formulario
 * Permite tanto establecer contraseña por primera vez como cambiarla si la olvidó
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.json({ valid: false, error: "Token no proporcionado" }, { status: 400 });
  }

  const verificationToken = await prisma.verificationToken.findFirst({
    where: {
      token,
      expires: { gt: new Date() },
    },
  });

  if (!verificationToken) {
    return NextResponse.json({ valid: false, error: "Token inválido o expirado" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { email: verificationToken.identifier },
    select: { email: true, name: true, deletedAt: true },
  });

  if (!user || user.deletedAt) {
    return NextResponse.json(
      { valid: false, error: "Esta cuenta ya no está activa" },
      { status: 400 }
    );
  }

  return NextResponse.json({
    valid: true,
    email: user.email,
    name: user.name,
  });
}
