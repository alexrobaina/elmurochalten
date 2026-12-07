// "Salir" es un POST: borra la cookie de sesión y vuelve a Entrar.
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { nombresCookie, opcionesCookie } from "@/lib/panel/session";

export async function POST(request: NextRequest) {
  (await cookies()).set(nombresCookie().sesion, "", opcionesCookie(0));
  return NextResponse.redirect(new URL("/panel/entrar", request.nextUrl.origin), 303);
}
