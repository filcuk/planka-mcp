/**
 * Label helpers: name normalisation, duplicate detection, and resolving
 * label references (IDs or names) against a board's labels.
 */
import { Label } from "../schemas/entities.js";

export const LABEL_POSITION_GAP = 65536;

/** "Bug!", " bug ", "BUG" -> "bug". */
export function normalizeLabelName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Existing label whose name matches after normalisation, if any. */
export function findDuplicateLabel(
  name: string,
  labels: Label[]
): Label | undefined {
  const key = normalizeLabelName(name);
  if (!key) return undefined;
  return labels.find((label) => label.name && normalizeLabelName(label.name) === key);
}

/** Position that places a new label after all existing ones. */
export function nextLabelPosition(labels: Label[]): number {
  if (labels.length === 0) return LABEL_POSITION_GAP;
  return Math.max(...labels.map((label) => label.position)) + LABEL_POSITION_GAP;
}

/**
 * Map label IDs or names to label IDs. Names match case-insensitively and
 * ignoring punctuation; unknown references are reported, not dropped silently.
 */
export function resolveLabelRefs(
  refs: string[],
  labels: Label[]
): { labelIds: string[]; unknown: string[] } {
  const labelIds: string[] = [];
  const unknown: string[] = [];

  for (const ref of refs) {
    const byId = labels.find((label) => label.id === ref);
    const label = byId ?? findDuplicateLabel(ref, labels);
    if (label) {
      if (!labelIds.includes(label.id)) labelIds.push(label.id);
    } else {
      unknown.push(ref);
    }
  }

  return { labelIds, unknown };
}

/** "bug, feature, review" in board order — used in hints and errors. */
export function describeLabels(labels: Label[]): string {
  const names = [...labels]
    .sort((a, b) => a.position - b.position)
    .map((label) => label.name ?? label.color);
  return names.length > 0 ? names.join(", ") : "(no labels)";
}
