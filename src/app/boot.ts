import { restorePortablePreferences } from "../shared/portable"

// Restore before modules such as the personal dictionary read localStorage.
restorePortablePreferences().then(() => import("./main")).catch(error => {
  document.body.textContent = "Vialo 启动失败 / Startup failed · " + String(error)
})
