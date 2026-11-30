import { defineField, defineType } from "sanity";

import { CoursePrivateFileInput } from "../../components/CoursePrivateFileInput";

export default defineType({
  name: "coursePrivateFile", title: "Archivo protegido", type: "object",
  components: { input: CoursePrivateFileInput },
  validation: (Rule) => Rule.custom((value) => !value || (value.fileId && value.pathname) ? true : "Sube el archivo antes de publicar."),
  fields: [...["fileId", "internalFileRef", "pathname", "originalFilename", "contentType"].map((name) =>
    defineField({ name, type: "string", hidden: true, readOnly: true })
  ), defineField({ name: "size", type: "number", hidden: true, readOnly: true })],
});
