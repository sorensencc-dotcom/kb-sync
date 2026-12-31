import path from 'node:path';

const DISCONNECTED_RE = /Server disconnected without sending a response/i;

function retryableReason(error) {
  if (error?.code === 'ETIMEDOUT') return 'timed out';
  if (DISCONNECTED_RE.test(error?.message || '')) return 'disconnected';
  return null;
}

/**
 * Uploads a pack file, retrying once if the upload times out or the server disconnects.
 *
 * The failed attempt may have left a source in the notebook. It is never looked up or
 * returned: it may have no content, and a source with the same title may belong to another
 * process. The caller deletes sources by the IDs it gets here, so it must only get IDs
 * that its own upload returned. The next replacement run removes the leftover.
 */
export async function uploadWithTimeoutRetry({ upload, notebookId, file, logWarn = console.warn }) {
  const fileName = path.basename(file);
  let reason;
  try {
    return await upload(notebookId, file);
  } catch (error) {
    reason = retryableReason(error);
    if (!reason) throw error;
  }

  logWarn(`[UPLOAD] ${fileName} ${reason}; retrying once.`);
  let result;
  try {
    result = await upload(notebookId, file);
  } catch (error) {
    error.message += ` (the first attempt ${reason} and may have left a partial copy of ${fileName} in notebook ${notebookId})`;
    throw error;
  }
  const adjective = reason === 'timed out' ? 'timed-out' : 'disconnected';
  logWarn(`[WARN] An extra copy of ${fileName} from the ${adjective} attempt may be left in notebook ${notebookId}.`);
  return result;
}
