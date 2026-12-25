export const DEFAULT_IN_CHUNK_SIZE = 150;

/**
 * Splits large PostgREST `.in(...)` filters into bounded chunks so high-volume
 * queries never trigger 414 URI Too Long errors on GET requests.
 */
export async function queryInChunks<T>(
  ids: readonly string[],
  fetchChunk: (chunk: string[]) => Promise<{ data: T[] | null; error: { message: string } | null }>,
  chunkSize = DEFAULT_IN_CHUNK_SIZE,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const uniqueIds = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0))];
  if (uniqueIds.length === 0) return { data: [], error: null };

  const size = Math.max(1, chunkSize);
  const rows: T[] = [];
  for (let offset = 0; offset < uniqueIds.length; offset += size) {
    const slice = uniqueIds.slice(offset, offset + size);
    const result = await fetchChunk(slice);
    if (result.error) return { data: [], error: result.error };
    if (Array.isArray(result.data) && result.data.length > 0) {
      rows.push(...result.data);
    }
  }
  return { data: rows, error: null };
}
