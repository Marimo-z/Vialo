import type { ComponentPropsWithoutRef } from "react"

/** Preserve platform keyboard navigation, label association and form behavior. */
export function Select({ className = "", ...props }: ComponentPropsWithoutRef<"select">) {
  return <select {...props} className={"vialo-select " + className} />
}
