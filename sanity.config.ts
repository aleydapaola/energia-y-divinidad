import { visionTool } from "@sanity/vision";
import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";

import { studioEnvironment } from "./lib/sanity/studio-environment";
import { ProtectedAcademyDuplicateAction } from "./sanity/components/ProtectedAcademyDuplicateAction";
import { academyDocumentOptions } from "./sanity/lib/academy-document-options";
import {
  academyDocumentTypes,
  academyProtectedDocumentsEnabled,
} from "./sanity/lib/academy-document-policy";
import { schemaTypes } from "./sanity/schemas";

export default defineConfig({
  name: "default",
  ...studioEnvironment({
    projectId: process.env.SANITY_STUDIO_PROJECT_ID || process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
    dataset: process.env.SANITY_STUDIO_DATASET || process.env.NEXT_PUBLIC_SANITY_DATASET,
    appUrl: process.env.SANITY_STUDIO_APP_URL || process.env.NEXT_PUBLIC_APP_URL,
  }),
  plugins: [structureTool(), visionTool()],
  schema: { types: schemaTypes },
  document: academyProtectedDocumentsEnabled()
    ? {
        newDocumentOptions: academyDocumentOptions,
        actions: (previous, context) =>
          academyDocumentTypes.has(context.schemaType)
            ? previous.map((action) =>
                action.action === "duplicate" ? ProtectedAcademyDuplicateAction : action
              )
            : previous,
      }
    : undefined,
});
