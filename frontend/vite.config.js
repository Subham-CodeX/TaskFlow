import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {

  const isAndroid = mode === "android";

  return {

    build: {
      outDir: isAndroid ? "dist-android" : "dist",
    },

    resolve: {
      alias: {

        "@taskflow/chat": fileURLToPath(
          new URL(
            isAndroid
              ? "./src/platform/chat.android.jsx"
              : "./src/platform/chat.web.jsx",
            import.meta.url
          )
        ),

        "@taskflow/session": fileURLToPath(
          new URL(
            isAndroid
              ? "./src/platform/session.android.js"
              : "./src/platform/session.web.js",
            import.meta.url
          )
        ),

        "@taskflow/pwa": fileURLToPath(
          new URL(
            isAndroid
              ? "./src/platform/pwa.android.js"
              : "./src/platform/pwa.web.js",
            import.meta.url
          )
        ),


        "@taskflow/workspace": fileURLToPath(
          new URL(
            isAndroid
              ? "./src/platform/workspace.android.jsx"
              : "./src/platform/workspace.web.jsx",
            import.meta.url
          )
        ),

      },
    },

    plugins: [

      react(),

      ...(
        isAndroid
          ? []
          : [

              VitePWA({

                registerType: "autoUpdate",

                injectRegister: "auto",

                devOptions: {
                  enabled: true,
                },

                includeAssets: [
                  "favicon.svg",
                  "apple-touch-icon.png",
                  "maskable-icon-512.png",
                ],

                manifest: {

                  id: "/",

                  name: "TaskFlow",

                  short_name: "TaskFlow",

                  description:
                    "Modern Todo App built with React",

                  theme_color: "#6F42F5",

                  background_color: "#ffffff",

                  display: "standalone",

                  orientation: "portrait",

                  start_url: "/",

                  scope: "/",

                  icons: [

                    {
                      src: "icon-192.png",
                      sizes: "192x192",
                      type: "image/png",
                    },

                    {
                      src: "icon-512.png",
                      sizes: "512x512",
                      type: "image/png",
                    },

                    {
                      src: "maskable-icon-512.png",
                      sizes: "512x512",
                      type: "image/png",
                      purpose: "maskable",
                    },

                  ],

                },

              }),

            ]
      ),

    ],

  };

});