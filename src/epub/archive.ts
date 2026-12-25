import { BlobReader, BlobWriter, TextWriter, Uint8ArrayWriter, ZipReader, configure, type FileEntry } from '@zip.js/zip.js'

configure({ useWebWorkers: false })

export class Archive {
  private entries = new Map<string, FileEntry>()
  private lowercase = new Map<string, FileEntry>()

  static async open(file: Blob): Promise<Archive> {
    const archive = new Archive()
    const entries = await new ZipReader(new BlobReader(file)).getEntries()
    for (const entry of entries) {
      if (entry.directory) continue
      archive.entries.set(entry.filename, entry)
      archive.lowercase.set(entry.filename.toLowerCase(), entry)
    }
    return archive
  }

  private find(path: string) {
    return this.entries.get(path) ?? this.lowercase.get(path.toLowerCase())
  }

  has(path: string) {
    return this.find(path) !== undefined
  }

  names() {
    return Array.from(this.entries.keys())
  }

  async text(path: string): Promise<string | null> {
    const entry = this.find(path)
    return entry ? entry.getData(new TextWriter()) : null
  }

  async bytes(path: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const entry = this.find(path)
    return entry ? ((await entry.getData(new Uint8ArrayWriter())) as Uint8Array<ArrayBuffer>) : null
  }

  async blob(path: string, type: string): Promise<Blob | null> {
    const entry = this.find(path)
    return entry ? entry.getData(new BlobWriter(type)) : null
  }
}
