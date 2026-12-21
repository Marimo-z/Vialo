import { toggleFavorite, useFavorites } from "./favorites"
import { t } from "../../shared/i18n"
import { pathStartsWith, samePath } from "../../shared/lib/paths"
import { useWorkspace } from "./store"

export function FavoriteMenuItem({ path, close }: { path: string; close: () => void }) {
  const root = useWorkspace(state => state.root)
  const { paths } = useFavorites(root)
  if (!root || !pathStartsWith(path, root)) return null
  const saved = paths.some(item => samePath(item, path))
  return <button type="button" onClick={() => {
    close()
    void toggleFavorite(root, path)
  }}>{saved ? t("removeFavorite") : t("addFavorite")}</button>
}
