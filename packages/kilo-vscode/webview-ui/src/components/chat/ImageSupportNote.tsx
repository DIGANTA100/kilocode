// kilocode_change - new file (CannonBolt AG-026): says before sending that the chosen model won't get the images
import { Show, type Component } from "solid-js"
import { useLanguage } from "../../context/language"
import { sanitizeName } from "../shared/model-selector-utils"
import type { ProviderModel } from "../../types/messages"

/**
 * The engine sends images only to a model known to take them; for any other it sends a line of text
 * instead. Without this note the user learns that only from the answer. A model whose capabilities
 * haven't arrived yet gets no note.
 */
export function imagesDropped(images: number, model: Pick<ProviderModel, "capabilities"> | undefined): boolean {
  return images > 0 && model?.capabilities?.input?.image === false
}

export const ImageSupportNote: Component<{
  images: number
  model: Pick<ProviderModel, "id" | "name" | "capabilities"> | undefined
}> = (props) => {
  const language = useLanguage()
  return (
    <Show when={imagesDropped(props.images, props.model)}>
      <div class="image-support-note" role="status">
        {language.t("prompt.images.unsupported", { model: sanitizeName(props.model?.name || props.model?.id || "") })}
      </div>
    </Show>
  )
}
