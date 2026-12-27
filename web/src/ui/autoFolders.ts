// Shared pre-made default folders and extension-based auto-routing
// used identically in both SkyLocker Cloud and Own Telegram modes.

export const DEFAULT_FOLDER_NAMES = ["Photos", "Videos", "Documents", "Music"] as const;
export type DefaultFolderName = (typeof DEFAULT_FOLDER_NAMES)[number];

const EXT_TO_FOLDER: Record<string, DefaultFolderName> = {
  // Photos
  jpg: "Photos",
  jpeg: "Photos",
  png: "Photos",
  gif: "Photos",
  webp: "Photos",
  heic: "Photos",
  heif: "Photos",
  bmp: "Photos",
  svg: "Photos",
  raw: "Photos",
  avif: "Photos",
  // Videos
  mp4: "Videos",
  m4v: "Videos",
  webm: "Videos",
  mov: "Videos",
  mkv: "Videos",
  avi: "Videos",
  wmv: "Videos",
  flv: "Videos",
  ogv: "Videos",
  "3gp": "Videos",
  // Documents
  pdf: "Documents",
  doc: "Documents",
  docx: "Documents",
  xls: "Documents",
  xlsx: "Documents",
  ppt: "Documents",
  pptx: "Documents",
  txt: "Documents",
  md: "Documents",
  csv: "Documents",
  rtf: "Documents",
  odt: "Documents",
  ods: "Documents",
  odp: "Documents",
  json: "Documents",
  // Music
  mp3: "Music",
  wav: "Music",
  flac: "Music",
  m4a: "Music",
  aac: "Music",
  ogg: "Music",
  opus: "Music",
  wma: "Music",
};

/**
 * Returns the default folder name matching a file's extension, or null
 * for unrecognized extensions (which stay in "No folder").
 */
export function matchAutoFolderName(fileName: string): DefaultFolderName | null {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0 || dot === fileName.length - 1) return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  return EXT_TO_FOLDER[ext] ?? null;
}
