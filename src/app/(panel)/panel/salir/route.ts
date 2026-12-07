// "Salir" (sign out) is a POST: it deletes the session cookie and goes back to Entrar.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { cookieNames, cookieOptions } from "@/lib/panel/session";

export async function POST(request: NextRequest) {
  (await cookies()).set(cookieNames().session, "", cookieOptions(0));
  return NextResponse.redirect(new URL("/panel/entrar", request.nextUrl.origin), 303);
}
