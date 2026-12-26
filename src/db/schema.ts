import { index, integer, jsonb, pgTable, real, serial, text, timestamp } from "drizzle-orm/pg-core";

/** Rebuilt KRL timetable pulled from the public ShioriLabs API. */
export const timetableSnapshots = pgTable("timetable_snapshots", {
  id: serial("id").primaryKey(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  sourceUpdatedAt: text("source_updated_at").notNull(),
  tripCount: integer("trip_count").notNull(),
  trips: jsonb("trips").notNull(),
});

/** Passenger reports: the only "what is happening now" signal, since no open real-time feed exists. */
export const reports = pgTable(
  "reports",
  {
    id: serial("id").primaryKey(),
    targetType: text("target_type").notNull(), // station | train
    targetId: text("target_id").notNull(),
    targetName: text("target_name").notNull(),
    kind: text("kind").notNull(), // lancar | telat | padat | gangguan
    note: text("note").notNull().default(""),
    device: text("device").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reports_target_idx").on(t.targetType, t.targetId, t.createdAt), index("reports_created_idx").on(t.createdAt)],
);

/** Latest GPS-derived delay per sharing device. Coordinates are matched to the track and then discarded. */
export const livePings = pgTable(
  "live_pings",
  {
    device: text("device").primaryKey(),
    tripId: text("trip_id").notNull(),
    serviceDate: text("service_date").notNull(),
    ipHash: text("ip_hash").notNull(),
    delaySec: integer("delay_sec").notNull(),
    speed: real("speed"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("live_pings_updated_idx").on(t.updatedAt), index("live_pings_ip_idx").on(t.ipHash)],
);
