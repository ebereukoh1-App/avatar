import type { MemoryNote, SavedMessage } from "./types.ts";

const STOP_WORDS = new Set(
  "a an and are as at be by can company could do does for from has have how i in is it me my of on or our please that the their this to us was we what when where which who will with would you your".split(
    " ",
  ),
);

function words(text: string) {
  return [
    ...new Set(
      (text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
        (word) => word.length > 1 && !STOP_WORDS.has(word),
      ),
    ),
  ];
}

// Deliberately small, inspectable keyword retrieval. No embeddings or extra API charges.
export function retrieveNotes(
  notes: MemoryNote[],
  query: string,
): MemoryNote[] {
  const terms = words(query);
  let remaining = 12_000;
  return notes
    .map((note) => {
      const title = new Set(words(note.title));
      const body = new Set(words(note.content));
      return {
        note,
        score: terms.reduce(
          (score, term) =>
            score + (title.has(term) ? 3 : 0) + (body.has(term) ? 1 : 0),
          0,
        ),
      };
    })
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || b.note.updatedAt.localeCompare(a.note.updatedAt),
    )
    .slice(0, 4)
    .flatMap(({ note }) => {
      if (remaining <= 0) return [];
      const content = note.content.slice(0, remaining);
      remaining -= content.length;
      return [{ ...note, content }];
    });
}

export function boundedHistory(messages: SavedMessage[]) {
  const result: SavedMessage[] = [];
  let length = 0;
  for (const message of messages.slice(-24).reverse()) {
    if (length + message.content.length > 32_000) break;
    result.unshift(message);
    length += message.content.length;
  }
  return result;
}
