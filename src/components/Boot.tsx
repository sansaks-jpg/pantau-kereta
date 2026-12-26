"use client";

import { useEffect } from "react";

/** Starts the map engine once the static shell is in the DOM. */
export default function Boot() {
  useEffect(() => {
    void import("@/engine/main.js");
  }, []);
  return null;
}
