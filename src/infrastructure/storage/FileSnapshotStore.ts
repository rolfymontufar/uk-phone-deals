import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { DealsSnapshot, SnapshotReader } from '../../application/ports'

export class FileSnapshotStore implements SnapshotReader {
  constructor(private readonly path: string) {}

  async read(): Promise<DealsSnapshot> {
    return JSON.parse(await readFile(this.path, 'utf8')) as DealsSnapshot
  }

  async write(snapshot: DealsSnapshot): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true })
    await writeFile(this.path, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
  }
}
