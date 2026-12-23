"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getRequiredUserId } from "@/lib/auth";
import {
  ADMIN_PREVIEW_COOKIE,
  isAdminEmail,
  isAdminPreview,
} from "@/lib/admin/preview";
import { prisma } from "@/lib/prisma";

/**
 * Sätter eller stänger av "granska som". Bara admin — för alla andra är
 * åtgärden ett tyst nej, och cookien de ändå kan sätta för hand läses aldrig.
 */
export async function setAdminPreviewAction(
  formData: FormData,
): Promise<void> {
  const userId = await getRequiredUserId();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });

  if (!isAdminEmail(user?.email)) {
    return;
  }

  const raw = formData.get("granskaSom");
  const jar = await cookies();

  if (isAdminPreview(raw)) {
    jar.set(ADMIN_PREVIEW_COOKIE, raw, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      // En arbetsdag. Ett granskningsläge som överlever helgen är en fälla:
      // admin undrar på måndagen varför tjänsten "är trasig".
      maxAge: 8 * 60 * 60,
    });
  } else {
    jar.delete(ADMIN_PREVIEW_COOKIE);
  }

  revalidatePath("/", "layout");
}
