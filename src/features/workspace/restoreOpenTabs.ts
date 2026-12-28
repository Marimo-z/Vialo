import { isViewer } from "../../shared/textFiles"
import { api, type NoteFile } from "../../shared/api"

// Bound concurrent reads and publish in tab order, even if a file disappeared.
export async function restoreOpenTabs(
  paths: readonly string[],
  cancelled: () => boolean,
  open: (path: string, note: NoteFile) => void,
) {
  paths = paths.filter(path => !isViewer(path))
  const batch = 4
  for (let i = 0; i < paths.length && !cancelled(); i += batch) {
    const group = paths.slice(i, i + batch)
    const notes = await Promise.allSettled(group.map(path => api.readNote(path)))
    for (const [index, note] of notes.entries()) {
      if (cancelled()) return
      if (note.status === "fulfilled") await open(group[index], note.value)
    }
  }
}
