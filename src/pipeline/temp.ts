import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

/** Own exactly one fresh temporary directory and remove it on success, failure or cancellation. */
export const withTemporaryWorkspace = async <T>(
  action: (directory: string) => Promise<T>,
  parentDirectory = tmpdir(),
): Promise<T> => {
  const directory = await mkdtemp(join(parentDirectory, 'frilremotion-'));
  try {
    return await action(directory);
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
};
