// Store a copy in this app's local WebView profile. Loading from bytes keeps
// the font independent of the source path and requires no filesystem grants.
function fontStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("vialo-fonts", 1)
    open.onupgradeneeded = () => open.result.createObjectStore("files")
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction("files", mode)
      const request = run(tx.objectStore("files"))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })
}

export async function importedFonts() {
  return (await fontStore("readonly", store => store.getAllKeys())).map(String)
}

const faces = new Map<string, Promise<FontFace>>()

async function decode(bytes: ArrayBuffer) {
  const signature = new DataView(bytes).getUint32(0)
  if (signature !== 0x00010000 && signature !== 0x4f54544f && signature !== 0x74727565) throw Error("Invalid font")
  return new FontFace("Vialo-" + crypto.randomUUID(), bytes).load()
}

export async function importFont(file: File) {
  if (!/\.(ttf|otf)$/i.test(file.name)) throw Error("Unsupported font")
  const key = "file:" + file.name
  const bytes = await file.arrayBuffer()
  const face = await decode(bytes)
  await fontStore("readwrite", store => store.put(bytes, key))
  const old = faces.get(key)
  if (old) void old.then(value => document.fonts.delete(value), () => {})
  faces.set(key, Promise.resolve(face))
  return key
}

export function customFamily(key: string) {
  if (key.startsWith("system:")) return JSON.stringify(key.slice(7)) + ", var(--font-ui)"
  return "var(--font-ui)"
}

export async function loadImportedFont(key: string) {
  let pending = faces.get(key)
  if (!pending) {
    pending = fontStore<ArrayBuffer>("readonly", store => store.get(key)).then(decode)
    faces.set(key, pending)
    pending.catch(() => faces.delete(key))
  }
  const face = await pending
  document.fonts.add(face)
  return face.family + ", var(--font-ui)"
}
