import "maplibre-gl/dist/maplibre-gl.css";
import "@/engine/app.css";
import Boot from "@/components/Boot";
import { SHELL } from "@/engine/shell";

export default function Home() {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: SHELL }} />
      <noscript>Pantau Kereta butuh JavaScript untuk menampilkan peta.</noscript>
      <Boot />
    </>
  );
}
