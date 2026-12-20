import type { ComponentPropsWithoutRef } from "react"
import { t } from "../i18n"
import { IconClose } from "./icons"

export function CloseButton({ className = "", ...props }: ComponentPropsWithoutRef<"button">) {
  return (
    <button type="button" aria-label={t("close")} className={"dialog-close " + className} {...props}>
      <IconClose width={16} height={16} />
    </button>
  )
}
