import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isGuestChatEnabled } from "@/lib/quota/guest";

const PUBLIC_PAGE_PREFIXES = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/auth/",
];

const PROTECTED_PAGE_PREFIXES = [
  "/chat",
  "/account",
  "/dashboard",
  "/studios",
  "/admin",
];

const PROTECTED_API_PREFIXES = [
  "/api/chat",
  "/api/account",
  "/api/conversations",
  "/api/dashboard",
  "/api/studios",
  "/api/files",
  "/api/admin",
];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`) || (prefix.endsWith("/") && pathname.startsWith(prefix))
  );
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const { pathname, search } = request.nextUrl;
  const guestChatEnabled = isGuestChatEnabled();

  const isGuestAllowedRoute =
    guestChatEnabled &&
    (pathname === "/chat" ||
      pathname.startsWith("/chat/") ||
      pathname === "/api/chat/guest");

  const isProtectedPage =
    !isGuestAllowedRoute && matchesPrefix(pathname, PROTECTED_PAGE_PREFIXES);
  const isProtectedApi =
    !isGuestAllowedRoute && matchesPrefix(pathname, PROTECTED_API_PREFIXES);

  if (!url || !anonKey) {
    if (isProtectedApi) {
      return NextResponse.json(
        { error: "Authentication service is not configured on the server." },
        { status: 503 }
      );
    }
    if (isProtectedPage) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("redirectedFrom", `${pathname}${search}`);
      loginUrl.searchParams.set("reason", "auth_unconfigured");
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Do not run logic between createServerClient and supabase.auth.getUser().
  let user = null;
  let error: unknown = null;
  try {
    const res = await supabase.auth.getUser();
    user = res.data.user;
    error = res.error;
  } catch (err) {
    error = err;
  }

  const hadSessionCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

  if (!user || error) {
    if (isProtectedApi) {
      return NextResponse.json(
        {
          error:
            hadSessionCookie
              ? "Your session has expired. Please sign in again."
              : "Authentication required. Please sign in to continue.",
        },
        { status: 401 }
      );
    }

    if (isProtectedPage) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("redirectedFrom", `${pathname}${search}`);
      if (hadSessionCookie) {
        loginUrl.searchParams.set("reason", "session_expired");
      }
      return NextResponse.redirect(loginUrl);
    }

    return supabaseResponse;
  }

  // Redirect already signed-in users away from login/register pages to /chat
  if (
    (pathname === "/login" || pathname === "/register") &&
    !matchesPrefix(pathname, ["/auth/"])
  ) {
    const dest = request.nextUrl.clone();
    dest.pathname = "/chat";
    dest.search = "";
    const redirectResponse = NextResponse.redirect(dest);
    supabaseResponse.cookies.getAll().forEach((c) => {
      redirectResponse.cookies.set(c);
    });
    return redirectResponse;
  }

  // Keep public routes accessible
  if (pathname === "/" || matchesPrefix(pathname, PUBLIC_PAGE_PREFIXES)) {
    return supabaseResponse;
  }

  return supabaseResponse;
}
