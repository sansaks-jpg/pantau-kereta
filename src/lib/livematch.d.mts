export declare const MAX_TRACK_DIST_M: number;
export declare const MAX_ACCURACY_M: number;
export declare const MIN_FORWARD_M: number;
export declare const MIN_SPEED_KMH: number;
export declare const MAX_SPEED_KMH: number;
export declare const MIN_DELAY_SEC: number;
export declare const MAX_DELAY_SEC: number;
export declare const MAX_CLOCK_SKEW_MS: number;
export declare function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number;

export interface GpsSample {
  lat: number;
  lng: number;
  accuracy: number;
  ts: number;
  speed?: number | null;
}

export type VerifyResult =
  | { delay: number; speedMs: number; maxKmh: number; error?: undefined }
  | { error: string; delay?: undefined; speedMs?: undefined; maxKmh?: undefined };

export declare function verifyMotionFix(
  timetable: { body: string; fetchedAt: number },
  input: {
    tripId: string;
    date: string;
    prev: GpsSample;
    curr: GpsSample;
  },
): Promise<VerifyResult>;

export declare function verifySingleFix(
  timetable: { body: string; fetchedAt: number },
  input: {
    tripId: string;
    date: string;
    curr: GpsSample;
  },
): Promise<VerifyResult>;
