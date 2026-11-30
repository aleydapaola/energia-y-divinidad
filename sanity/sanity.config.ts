import { visionTool } from "@sanity/vision";
import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";

import { ProtectedAcademyDuplicateAction } from "./components/ProtectedAcademyDuplicateAction";
import { academyDocumentOptions } from "./lib/academy-document-options";
import { academyDocumentTypes, academyProtectedDocumentsEnabled } from "./lib/academy-document-policy";
import { schemaTypes } from "./schemas";
import { studioEnvironment } from "../lib/sanity/studio-environment";

export default defineConfig({
  name: "default",
  ...studioEnvironment({
    projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
    dataset: process.env.NEXT_PUBLIC_SANITY_DATASET,
    appUrl: process.env.NEXT_PUBLIC_APP_URL,
  }),
  basePath: "/studio",
  // Private uploads: token auth only for the embedded EYD Preview/Production Studio.
  auth:
    ((process.env.NEXT_PUBLIC_SANITY_PROJECT_ID === "81jpalr2" &&
      ["preview", "production"].includes(process.env.NEXT_PUBLIC_SANITY_DATASET || "")) ||
      (process.env.NEXT_PUBLIC_SANITY_PROJECT_ID === "cuokjftc" &&
        process.env.NEXT_PUBLIC_SANITY_DATASET === "preview"))
      ? { loginMethod: "token" }
      : undefined,
  plugins: [structureTool(), visionTool()],
  schema: { types: schemaTypes },
  document: academyProtectedDocumentsEnabled() ? {
    newDocumentOptions: academyDocumentOptions,
    actions: (previous, context) => academyDocumentTypes.has(context.schemaType)
      ? previous.map((action) => action.action === "duplicate" ? ProtectedAcademyDuplicateAction : action)
      : previous,
  } : undefined,
});
