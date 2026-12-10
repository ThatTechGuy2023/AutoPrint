import { NextRequest, NextResponse } from "next/server";
import { getPublicSettings } from "@/lib/config";

export async function GET() {
  return NextResponse.json(getPublicSettings());
}
