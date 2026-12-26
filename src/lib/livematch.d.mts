export function matchFix(
  timetable: { body: string; fetchedAt: number },
  fix: { tripId: string; date: string; lat: number; lng: number },
): Promise<{ delay: number; error?: undefined } | { error: string; delay?: undefined }>;

export function matchStation(
  timetable: { body: string; fetchedAt: number },
  checkin: { tripId: string; date: string; stationId: string },
): Promise<{ delay: number; error?: undefined } | { error: string; delay?: undefined }>;
