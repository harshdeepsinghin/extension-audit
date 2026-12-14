import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Chrome extension IDs are 32 lowercase chars in a-p; extracts one from a bare ID or a CWS URL.
const CWS_ID_PATTERN = /[a-p]{32}/;

export function extractExtensionId(value: string): string | null {
  if (!value) return null;
  const match = value.trim().toLowerCase().match(CWS_ID_PATTERN);
  return match ? match[0] : null;
}

export function isPendingExtensionName(name: string | null | undefined): boolean {
  return !!name && name.startsWith("Fetching details for");
}

export function isFailedExtensionName(name: string | null | undefined): boolean {
  return !!name && name.startsWith("Scan failed for");
}
