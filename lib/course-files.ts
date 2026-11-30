/** Metadata shared with Studio. Credentials and authorization stay on the server. */
export type CoursePrivateFile = {
  _type: "coursePrivateFile";
  fileId: string;
  pathname: string;
  originalFilename?: string;
  contentType?: string;
};
export function courseFilePrefix(dataset: string, documentId: string) {
  return `academy/${dataset}/${documentId.replace(/^drafts\./, "")}/`;
}
export function validCourseFilePath(pathname: string, dataset: string, documentId: string) {
  try {
    const decoded = decodeURIComponent(pathname);
    return (
      decoded.startsWith(courseFilePrefix(dataset, documentId)) &&
      !decoded.includes("..") &&
      !/[\\\u0000-\u001f\u007f]/.test(decoded)
    );
  } catch {
    return false;
  }
}
export function courseFileUrl(courseId: string, documentId: string, fileId: string) {
  return `/api/courses/${encodeURIComponent(courseId)}/files/${encodeURIComponent(documentId)}/${encodeURIComponent(fileId)}`;
}
export function findCourseFile(value: unknown, fileId: string): CoursePrivateFile | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const object = value as Record<string, unknown>;
  if (
    object._type === "coursePrivateFile" &&
    object.fileId === fileId &&
    typeof object.pathname === "string"
  ) {
    return object as CoursePrivateFile;
  }
  for (const child of Object.values(object)) {
    const result = findCourseFile(child, fileId);
    if (result) {
      return result;
    }
  }
  return null;
}
/** Convert private metadata into authorized application URLs, never storage paths. */
export function resolveCourseFiles<T>(value: T, courseId: string, documentId: string): T {
  if (Array.isArray(value)) {
    return value.map((child) => resolveCourseFiles(child, courseId, documentId)) as T;
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  const original = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(original)) {
    if (key !== "privateFile") {
      result[key] = resolveCourseFiles(child, courseId, documentId);
    }
  }
  const file = original.privateFile as CoursePrivateFile | undefined;
  if (file?.fileId && file._type === "coursePrivateFile") {
    const url = courseFileUrl(courseId, documentId, file.fileId);
    const type = original.blockType || original._type;
    if (type === "video" || type === "lessonVideoBlock" || original.lessonType === "video") {
      result.videoUrl = url;
    } else if (type === "audio" || type === "lessonAudioBlock") {
      result.audioFileUrl = url;
      delete result.audioFile;
    } else if (type === "image" || type === "lessonImageBlock") {
      result.imageUrl = url;
      delete result.image;
    } else {
      result.fileUrl = url;
      result.fileName = file.originalFilename;
      delete result.file;
    }
  }
  return result as T;
}
