import { Select as Base, type SelectProps } from "@opencode-ai/ui/select"
import type { ButtonProps } from "@opencode-ai/ui/button"
import { changed } from "./select-change"

export * from "@opencode-ai/ui/select"

export function Select<T>(props: SelectProps<T> & Omit<ButtonProps, "children">) {
  const key = (item: T) => (props.value ? props.value(item) : (item as string))

  return (
    <Base
      {...props}
      // kilocode_change start - CannonBolt: an option with an empty value ("Default") counts as nothing chosen, and the box was blank
      placeholder={
        props.placeholder ??
        (props.current !== undefined && key(props.current) === "" ? props.label?.(props.current) : undefined)
      }
      // kilocode_change end
      onSelect={(next) => {
        if (!changed(props.current, next, key)) return
        props.onSelect?.(next)
      }}
    />
  )
}
