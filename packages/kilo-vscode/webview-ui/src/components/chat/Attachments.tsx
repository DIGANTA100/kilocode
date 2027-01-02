// kilocode_change - new file (CannonBolt): the composer's attach button and the files it holds
import { For, Show, type Component } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { IconButton } from "@kilocode/kilo-ui/icon-button"
import { Tooltip } from "@kilocode/kilo-ui/tooltip"
import { showToast } from "@kilocode/kilo-ui/toast"
import { useLanguage } from "../../context/language"
import type { ImageAttachment } from "../../hooks/useImageAttachments"
import { isImage, MAX_FILE_BYTES, MAX_TEXT_BYTES, type Rejection } from "../../utils/read-attachment"

const LIMITS: Partial<Record<Rejection, string>> = {
  large: `${MAX_FILE_BYTES / (1024 * 1024)} MB`,
  "large-text": `${MAX_TEXT_BYTES / 1024} KB`,
}

/** Says which file was not attached, and why. */
export function useRejectedFiles() {
  const language = useLanguage()
  return (filename: string, reason: Rejection) =>
    showToast({
      variant: "error",
      title: language.t("prompt.attach.failed", { file: filename }),
      description: language.t(`prompt.attach.failed.${reason}`, { limit: LIMITS[reason] ?? "" }),
    })
}

export const AttachButton: Component<{ disabled?: boolean; onFiles: (files: File[]) => void }> = (props) => {
  const language = useLanguage()
  let input: HTMLInputElement | undefined
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          // Cleared, so picking the same file again after removing it still counts as a change.
          event.currentTarget.value = ""
          if (files.length > 0) props.onFiles(files)
        }}
      />
      <Tooltip value={language.t("prompt.attach.tooltip")} placement="top" openDelay={0}>
        <IconButton
          icon="paperclip"
          variant="ghost"
          size="small"
          class="prompt-attach-button"
          disabled={props.disabled}
          onClick={() => input?.click()}
          aria-label={language.t("prompt.attach")}
        />
      </Tooltip>
    </>
  )
}

export const AttachmentList: Component<{
  files: ImageAttachment[]
  disabled?: boolean
  onPreview: (file: ImageAttachment) => void
  onRemove: (id: string) => void
}> = (props) => {
  const language = useLanguage()
  return (
    <Show when={props.files.length > 0}>
      <div class="image-attachments">
        <For each={props.files}>
          {(file) => (
            <div class="image-attachment" classList={{ "image-attachment--file": !isImage(file.mime) }}>
              <Show
                when={isImage(file.mime)}
                fallback={
                  <div class="file-attachment" title={file.filename}>
                    <Icon name="file" size="small" />
                    <span class="file-attachment-name">{file.filename}</span>
                  </div>
                }
              >
                <img
                  src={file.dataUrl}
                  alt={file.filename}
                  title={file.filename}
                  onClick={() => props.onPreview(file)}
                />
              </Show>
              <IconButton
                icon="close-small"
                variant="ghost"
                size="small"
                class="image-attachment-remove"
                disabled={props.disabled}
                onClick={() => {
                  if (!props.disabled) props.onRemove(file.id)
                }}
                aria-label={language.t("prompt.attach.remove", { file: file.filename })}
              />
            </div>
          )}
        </For>
      </div>
    </Show>
  )
}
