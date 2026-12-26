import { after } from "next/server";
import { currentTimetable, refreshIfStale } from "@/lib/timetable";

export const dynamic = "force-dynamic";

export async function GET() {
  const t = await currentTimetable();
  after(() => refreshIfStale(t.fetchedAt));
  return new Response(t.body, {
    headers: { "content-type": "application/json", "cache-control": "public, max-age=900, stale-while-revalidate=86400" },
  });
}
