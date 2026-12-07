import { z } from 'zod';
import { loadJson, saveJson } from '../../lib/storage.ts';

/** Unsent score-sheet input, kept per room and round so a refresh doesn't lose it. */
const draftSchema = z.object({
  scores: z.record(z.string(), z.number().nullable()),
  note: z.string(),
});
export type SheetDraft = z.infer<typeof draftSchema>;

const slot = (code: string, roundIndex: number) => `sheet-draft:${code}:${roundIndex}`;

export function loadSheetDraft(code: string, roundIndex: number): SheetDraft | null {
  return loadJson(slot(code, roundIndex), draftSchema);
}

export function saveSheetDraft(code: string, roundIndex: number, draft: SheetDraft | null): void {
  saveJson(slot(code, roundIndex), draft);
}
