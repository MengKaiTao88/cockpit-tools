import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

export function imageStore(root) {
  const memory = new Map();
  const file = (id) => {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('invalid');
    return join(root, 'inspection-images', id + '.png');
  };
  return {
    async write(id, png) {
      if (!root) return memory.set(id, png);
      await mkdir(join(root, 'inspection-images'), { recursive: true, mode: 0o700 });
      await writeFile(file(id), Buffer.from(png, 'base64'), { flag: 'wx', mode: 0o600 });
    },
    async read(id) {
      if (!root) return memory.get(id) || null;
      try {
        return (await readFile(file(id))).toString('base64');
      } catch {
        return null;
      }
    },
    async remove(id) {
      if (!root) return memory.delete(id);
      await unlink(file(id)).catch(() => {});
    },
  };
}
