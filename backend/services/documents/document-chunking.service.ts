export interface DocumentChunk {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  startOffset: number;
  endOffset: number;
}

export interface DocumentChunkingOptions {
  maxCharacters?: number;
  overlapCharacters?: number;
}

export function chunkDocumentPages(
  pages: Array<{ pageNumber: number; text: string }>,
  options: DocumentChunkingOptions = {},
): DocumentChunk[] {
  const maxCharacters = options.maxCharacters ?? 1200;
  const overlapCharacters = options.overlapCharacters ?? 150;

  if (
    !Number.isInteger(maxCharacters) ||
    maxCharacters < 200 ||
    !Number.isInteger(overlapCharacters) ||
    overlapCharacters < 0 ||
    overlapCharacters >= maxCharacters
  ) {
    throw new Error("Invalid document chunking options.");
  }

  const chunks: DocumentChunk[] = [];
  const seenPages = new Set<number>();

  for (const page of pages) {
    if (
      !Number.isInteger(page.pageNumber) ||
      page.pageNumber < 1 ||
      seenPages.has(page.pageNumber)
    ) {
      throw new Error("Document page numbers must be unique positive integers.");
    }

    seenPages.add(page.pageNumber);

    const text = page.text.trim();
    if (!text) continue;

    let start = 0;

    while (start < text.length) {
      let end = Math.min(start + maxCharacters, text.length);

      if (end < text.length) {
        const boundary = text.lastIndexOf(" ", end);
        if (boundary > start + Math.floor(maxCharacters * 0.6)) {
          end = boundary;
        }
      }

      const content = text.slice(start, end).trim();

      if (content) {
        chunks.push({
          chunkIndex: chunks.length,
          pageNumber: page.pageNumber,
          content,
          startOffset: start,
          endOffset: end,
        });
      }

      if (end >= text.length) break;
      start = Math.max(end - overlapCharacters, start + 1);
    }
  }

  return chunks.map((chunk, index) => ({
    ...chunk,
    chunkIndex: index,
  }));
}
