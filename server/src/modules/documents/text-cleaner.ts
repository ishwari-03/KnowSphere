/**
 * Text Cleaning Utility for Document Ingestion Pipeline
 * Cleans extracted text while strictly preserving paragraph boundaries,
 * meaningful punctuation, numbers, and document formatting.
 */

export function cleanText(rawText: string): string {
  if (!rawText || typeof rawText !== 'string') {
    return '';
  }

  return (
    rawText
      // 1. Normalize line endings to standard Unix \n
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      // 2. Remove non-printable control characters except standard whitespace (\n, \t)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      // 3. Normalize horizontal whitespace (tabs and multiple spaces into single space)
      .replace(/[ \t]+/g, ' ')
      // 4. Trim trailing/leading horizontal whitespace per line
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      // 5. Condense 3 or more consecutive newlines into 2 to preserve paragraph breaks
      .replace(/\n{3,}/g, '\n\n')
      // 6. Remove remaining leading/trailing whitespace
      .trim()
  );
}

/**
 * Splits cleaned text into distinct non-empty paragraphs
 */
export function cleanParagraphs(rawText: string): string[] {
  const cleaned = cleanText(rawText);
  if (!cleaned) return [];

  return cleaned
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}
