export interface GpsSample {
  lat: number;
  lng: number;
  ts: number;
}

export function verifyMotionFix(
  timetable: { body: string; fetchedAt: number },
  payload: { tripId: string; date: string; prev: GpsSample; curr: GpsSample },
): Promise<{ delay: number; speedMs: number; error?: undefined } | { error: string; delay?: undefined }>;
