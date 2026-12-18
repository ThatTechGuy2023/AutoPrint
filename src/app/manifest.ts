import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AutoPrint",
    short_name: "AutoPrint",
    description: "Upload documents, pay, and collect prints at an AutoPrint kiosk with a one-time OTP.",
    start_url: "/",
    display: "standalone",
    background_color: "#EEF4FF",
    theme_color: "#2563EB",
    orientation: "portrait",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
