export const SHIORI: string;
export function fetchKrlTrips(network: unknown): Promise<{ trips: unknown[]; sourceUpdatedAt: string; stations: number }>;
export function mergeKrl(base: unknown, snapshot: { trips: unknown[]; sourceUpdatedAt: string; fetchedAt: string }): unknown;
