import { errorMessage } from "../../shared/api"
import { explainError, t } from "../../shared/i18n"

export function isLikelyMissing(error: unknown) {
  const message = errorMessage(error).toLowerCase()
  return (
    message === "missing-folder" ||
    message === "missing" ||
    /\bos error 2\b/.test(message) ||
    message.includes("not found") ||
    message.includes("cannot find the file") ||
    message.includes("no such file") ||
    message.includes("系统找不到")
  )
}

export function explain(error: unknown) {
  if (errorMessage(error) === "portable-offline") return t("driveError")
  if (errorMessage(error) === "recycle-failed") return t("recycleError")
  if (isLikelyMissing(error)) {
    const message = errorMessage(error).toLowerCase()
    if (message === "missing-folder") return t("missingFolder")
    return t("missingFile")
  }
  return explainError(errorMessage(error))
}
