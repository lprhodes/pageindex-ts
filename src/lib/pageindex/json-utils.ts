/**
 * Extract JSON content from a response that may be wrapped in ```json code fences.
 */
export function getJsonContent(response: string): string {
  let result = response;
  const startIdx = result.indexOf('```json');
  if (startIdx !== -1) {
    result = result.substring(startIdx + 7);
  }
  const endIdx = result.lastIndexOf('```');
  if (endIdx !== -1) {
    result = result.substring(0, endIdx);
  }
  return result.trim();
}

/**
 * Extract and parse JSON from LLM response text.
 * Handles code fences, Python-style None values, trailing commas,
 * and other common LLM output quirks.
 */
export function extractJson(content: string): Record<string, unknown> | unknown[] {
  try {
    let jsonContent: string;
    const startIdx = content.indexOf('```json');
    if (startIdx !== -1) {
      const endIdx = content.lastIndexOf('```');
      jsonContent = content.substring(startIdx + 7, endIdx).trim();
    } else {
      jsonContent = content.trim();
    }
    // Clean up common issues
    jsonContent = jsonContent.replace(/None/g, 'null');
    jsonContent = jsonContent.replace(/\n/g, ' ').replace(/\r/g, ' ');
    jsonContent = jsonContent.replace(/\s+/g, ' ');
    try {
      return JSON.parse(jsonContent);
    } catch {
      // Remove trailing commas
      jsonContent = jsonContent.replace(/,\s*]/g, ']').replace(/,\s*}/g, '}');
      return JSON.parse(jsonContent);
    }
  } catch {
    return {};
  }
}
