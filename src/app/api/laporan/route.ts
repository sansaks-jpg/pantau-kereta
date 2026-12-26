import { createHash } from "node:crypto";
import { and, count, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { reports } from "@/db/schema";

export const dynamic = "force-dynamic";

const KINDS = ["lancar", "telat", "padat", "gangguan"];
const TYPES = ["station", "train"];
const WINDOW = 6 * 3600e3; // reports older than this no longer describe "now"

const columns = {
  id: reports.id,
  targetType: reports.targetType,
  targetId: reports.targetId,
  targetName: reports.targetName,
  kind: reports.kind,
  note: reports.note,
  createdAt: reports.createdAt,
};

export async function GET() {
  if (!db) {
    return Response.json({ reports: [] });
  }
  try {
    const rows = await db
      .select(columns)
      .from(reports)
      .where(gt(reports.createdAt, new Date(Date.now() - WINDOW)))
      .orderBy(desc(reports.createdAt))
      .limit(200);
    return Response.json({ reports: rows });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Laporan belum bisa dimuat." }, { status: 503 });
  }
}

export async function POST(req: Request) {
  if (!db) {
    return Response.json({ error: "Database belum dikonfigurasi." }, { status: 503 });
  }
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return Response.json({ error: "Format tidak dikenali." }, { status: 400 });
  }
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const targetType = text(b?.targetType, 10);
  const targetId = text(b?.targetId, 60);
  const targetName = text(b?.targetName, 80);
  const kind = text(b?.kind, 10);
  const note = text(b?.note, 140);
  if (!TYPES.includes(targetType) || !targetId || !targetName || !KINDS.includes(kind)) {
    return Response.json({ error: "Pilih kondisinya dulu." }, { status: 400 });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const device = createHash("sha256").update(`${ip}|${req.headers.get("user-agent") ?? ""}`).digest("hex").slice(0, 24);
  try {
    const [{ n }] = await db
      .select({ n: count() })
      .from(reports)
      .where(and(eq(reports.device, device), gt(reports.createdAt, new Date(Date.now() - 10 * 60e3))));
    if (n >= 5) return Response.json({ error: "Terlalu banyak laporan. Coba lagi 10 menit lagi." }, { status: 429 });
    const [row] = await db.insert(reports).values({ targetType, targetId, targetName, kind, note, device }).returning(columns);
    return Response.json({ report: row }, { status: 201 });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Laporan gagal disimpan. Coba lagi." }, { status: 503 });
  }
}
