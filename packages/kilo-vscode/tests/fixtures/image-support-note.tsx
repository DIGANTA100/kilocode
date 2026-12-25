// kilocode_change - new file (CannonBolt AG-026): the composer's note about images the model won't get
import assert from "node:assert/strict"
import { Window } from "happy-dom"

const window = new Window({ url: "https://kilo.test" })
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
})

const { createSignal } = await import("solid-js")
const { render } = await import("solid-js/web")
const { LanguageContext } = await import("../../webview-ui/src/context/language")
const { dict } = await import("../../webview-ui/src/i18n/en")
const { ImageSupportNote } = await import("../../webview-ui/src/components/chat/ImageSupportNote")

type Model = Parameters<typeof ImageSupportNote>[0]["model"]
const input = (image: boolean) => ({
  reasoning: false,
  input: { text: true, image, audio: false, video: false, pdf: false },
})
const blind: Model = { id: "groq/llama", name: "Llama 4", capabilities: input(false) }
const sees: Model = { id: "openai-codex/gpt-6-sol", name: "GPT-6 Sol", capabilities: input(true) }

const [images, setImages] = createSignal(0)
const [model, setModel] = createSignal<Model>(blind)
const t = (key: string, vars?: Record<string, string>) =>
  (dict as Record<string, string>)[key]!.replace(/\{\{(\w+)\}\}/g, (_, name) => vars?.[name] ?? "")

const root = document.createElement("div")
document.body.append(root)
render(
  () => (
    <LanguageContext.Provider value={{ t } as never}>
      <ImageSupportNote images={images()} model={model()} />
    </LanguageContext.Provider>
  ),
  root,
)

const note = () => root.querySelector('[role="status"]')?.textContent ?? ""

assert.equal(note(), "", "no image, no note")
setImages(1)
assert.equal(
  note(),
  "Images won't be sent: Llama 4 isn't known to take them. Choose a model that takes images.",
  "a model that can't take the image is named",
)
setModel(sees)
assert.equal(note(), "", "choosing a model that takes images removes the note")
setModel({ id: "x", name: "X" })
assert.equal(note(), "", "a model whose capabilities aren't known yet gets no note")
setModel(undefined)
assert.equal(note(), "", "no model, no note")
setModel(blind)
assert.notEqual(note(), "")
setImages(0)
assert.equal(note(), "", "removing the image removes the note")

console.log("image support note ok")
