import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { inspectCourseInvitation } from "@/lib/services/course-invitations";
import { client } from "@/sanity/lib/client";

import { AcceptInvitation } from "./AcceptInvitation";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Invitación a Academia",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await auth();
  if (!session?.user?.id) {
    redirect(`/auth/signin?callbackUrl=${encodeURIComponent(`/academia/invitacion/${token}`)}`);
  }
  let invitation;
  try {
    invitation = await inspectCourseInvitation(token, session.user.id);
  } catch {
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1>Invitación no disponible</h1>
        <p>Comprueba que has iniciado sesión con el correo verificado al que va dirigida.</p>
      </main>
    );
  }
  const course = await client.withConfig({ useCdn: false }).fetch<{
    title: string;
    slug: string;
  } | null>('*[_type == "course" && _id == $id && published == true][0]{title,"slug":slug.current}', { id: invitation.courseId });
  if (!course) {
    return <main className="p-6">La formación todavía no está disponible.</main>;
  }
  const plan = await prisma.installmentPlan.findFirst({
    where: {
      userId: session.user.id,
      itemId: invitation.courseId,
      personalized: true,
      status: { not: "CANCELLED" },
    },
  });
  return (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <h1 className="text-2xl">{course.title}</h1>
      <p>
        La invitación está dirigida a tu cuenta. En el siguiente paso podrás consultar las
        condiciones económicas y formalizar la matrícula.
      </p>
      <AcceptInvitation
        token={token}
        destination={plan ? "/mi-cuenta/cuotas" : `/academia/${encodeURIComponent(course.slug)}`}
      />
    </main>
  );
}
