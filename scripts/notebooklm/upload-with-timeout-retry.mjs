import path from 'node:path';

/**
 * Uploads a pack file, retrying once if the upload times out.
 *
 * The timed-out attempt may have left a source in the notebook. It is never looked up or
 * returned: it may have no content, and a source with the same title may belong to another
 * process. The caller deletes sources by the IDs it gets here, so it must only get IDs
 * that its own upload returned. The next replacement run removes the leftover.
 */
export async function uploadWithTimeoutRetry({ upload, notebookId, file, logWarn = console.warn }) {
  const fileName = path.basename(file);
  try {
    return await upload(notebookId, file);
  } catch (error) {
    if (error?.code !== 'ETIMEDOUT') throw error;
  }

  logWarn(`[UPLOAD] ${fileName} timed out; retrying once.`);
  let result;
  try {
    result = await upload(notebookId, file);
  } catch (error) {
    error.message += ` (the first attempt timed out and may have left a partial copy of ${fileName} in notebook ${notebookId})`;
    throw error;
  }
  logWarn(`[WARN] An extra copy of ${fileName} from the timed-out attempt may be left in notebook ${notebookId}.`);
  return result;
}
