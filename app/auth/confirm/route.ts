import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { sanitizeRedirectPath } from "@/lib/auth/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_OTP_TYPES: EmailOtpType[] = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
];

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const typeParam = searchParams.get("type") as EmailOtpType | null;
  const fallbackNext = typeParam === "recovery" ? "/reset-password" : "/chat";
  const next = sanitizeRedirectPath(searchParams.get("next"), fallbackNext);

  if (!tokenHash || !typeParam || !ALLOWED_OTP_TYPES.includes(typeParam)) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Invalid or expired verification link.")}`
    );
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/login?reason=auth_unconfigured`);
  }

  const { error } = await supabase.auth.verifyOtp({
    type: typeParam,
    token_hash: tokenHash,
  });

  if (error) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(error.message)}`
    );
  }

  return NextResponse.redirect(`${origin}${next}`);
}
