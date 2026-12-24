import path from 'node:path';
import { sourceIdOf, sourceTitleOf } from './nlm-source-backend.mjs';

const RELIST_ATTEMPTS = 3;

const isTimeout = error => error?.code === 'ETIMEDOUT';

async function listSources(list, notebookId) {
  const sources = await list(notebookId);
  // Read as empty, a bad listing would make every old source look new.
  if (!Array.isArray(sources)) throw new Error(`Unreadable source list for notebook ${notebookId}`);
  return sources;
}

/**
 * Uploads a pack file. A timed-out upload can still land on the server, so after a timeout
 * this looks for the new source and adopts it, or retries once if it never appears.
 * Only an ID that was absent before the first upload is adopted: the caller deletes the
 * old copies, so adopting one of those would lose the pack.
 */
export async function uploadWithReconcile({
  upload,
  list,
  notebookId,
  file,
  relistDelayMs = 10000,
  logWarn = console.warn,
}) {
  const fileName = path.basename(file);
  const titles = [fileName, path.parse(fileName).name].map(title => title.toLowerCase());
  const idsBefore = new Set((await listSources(list, notebookId)).map(sourceIdOf));

  const listNewIds = async () => (await listSources(list, notebookId))
    .filter(source => titles.includes(String(sourceTitleOf(source) ?? '').toLowerCase().trim()))
    .map(sourceIdOf)
    .filter(id => id && !idsBefore.has(id));

  const findLandedUpload = async timeoutError => {
    let listError;
    for (let attempt = 1; attempt <= RELIST_ATTEMPTS; attempt += 1) {
      if (attempt > 1) await new Promise(resolve => setTimeout(resolve, relistDelayMs));
      let newIds = [];
      try {
        newIds = await listNewIds();
        listError = null;
      } catch (error) {
        listError = error;
      }
      if (newIds.length > 1) {
        throw new Error(`Upload of ${fileName} timed out (ETIMEDOUT) and left ${newIds.length} new sources: ${newIds.join(', ')}`);
      }
      if (newIds.length === 1) {
        logWarn(`[UPLOAD] ${fileName} timed out but landed as ${newIds[0]}; using it.`);
        return { source_id: newIds[0] };
      }
    }
    // Without a listing, a retry could add a copy of an upload that did land.
    if (listError) {
      throw new Error(`${timeoutError.message}; could not check whether ${fileName} landed: ${listError.message}`);
    }
    return null;
  };

  try {
    return await upload(notebookId, file);
  } catch (error) {
    if (!isTimeout(error)) throw error;
    const landed = await findLandedUpload(error);
    if (landed) return landed;
  }

  logWarn(`[UPLOAD] ${fileName} timed out and did not land; retrying once.`);
  let result;
  try {
    result = await upload(notebookId, file);
  } catch (error) {
    if (!isTimeout(error)) throw error;
    const landed = await findLandedUpload(error);
    if (landed) return landed;
    throw error;
  }

  // The first upload may have landed during the retry. The retry's own ID is known, so keep it.
  const retryId = result?.source_id || result?.id || result?.source?.id;
  try {
    const extraIds = (await listNewIds()).filter(id => id !== retryId);
    if (retryId && extraIds.length > 0) {
      logWarn(`[WARN] ${fileName} was uploaded twice: using ${retryId}; extra copy left in notebook ${notebookId}: ${extraIds.join(', ')}`);
    }
  } catch (error) {
    logWarn(`[WARN] Could not check for an extra copy of ${fileName}: ${error.message}`);
  }
  return result;
}
