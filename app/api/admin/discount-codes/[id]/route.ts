import { NextResponse } from "next/server";
import { createClient } from "next-sanity";

import { auth } from "@/lib/auth";
import { assertIsolatedSanityWrites } from "@/lib/preview-safety";
import { prisma } from "@/lib/prisma";

function getWriteClient() {
  assertIsolatedSanityWrites();
  return createClient({
    projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
    dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
    apiVersion: process.env.NEXT_PUBLIC_SANITY_API_VERSION || "2024-01-01",
    useCdn: false,
    token: process.env.SANITY_API_TOKEN,
  });
}

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, deletedAt: true },
  });
  return user?.role === "ADMIN" && !user.deletedAt ? session : null;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (typeof body?.active !== "boolean" || Object.keys(body).length !== 1) {
    return NextResponse.json({error: "Indica si el código está activo."}, {status: 400});
  }

  const writeClient = getWriteClient();
  if (!(await writeClient.fetch(`*[_type == "discountCode" && _id == $id][0]._id`, { id }))) {
    return NextResponse.json({error: "Código no encontrado"}, {status: 404});
  }
  const updated = await writeClient.patch(id).set({active: body.active}).commit();
  return NextResponse.json({ code: updated });
}
