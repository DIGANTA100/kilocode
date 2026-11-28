import { createContext, createSignal, onCleanup, useContext, type Accessor, type ParentComponent } from "solid-js"
import {
  EMPTY_KILO_EMBEDDING_MODEL_CATALOG,
  type CannonBoltEmbeddingModelCatalog,
} from "@cannonbolt/kilo-indexing/embedding-models"
import { useVSCode } from "./vscode"
import type { ExtensionMessage } from "../types/messages"

type CannonBoltEmbeddingModelsContextValue = {
  catalog: Accessor<CannonBoltEmbeddingModelCatalog>
}

export const CannonBoltEmbeddingModelsContext = createContext<CannonBoltEmbeddingModelsContextValue>()

export const CannonBoltEmbeddingModelsProvider: ParentComponent = (props) => {
  const vscode = useVSCode()
  const [catalog, setCatalog] = createSignal<CannonBoltEmbeddingModelCatalog>(EMPTY_KILO_EMBEDDING_MODEL_CATALOG)

  const unsubscribe = vscode.onMessage((message: ExtensionMessage) => {
    if (message.type !== "kiloEmbeddingModelsLoaded") return
    setCatalog(message.catalog)
  })

  vscode.postMessage({ type: "requestCannonBoltEmbeddingModels" })

  onCleanup(unsubscribe)

  return <CannonBoltEmbeddingModelsContext.Provider value={{ catalog }}>{props.children}</CannonBoltEmbeddingModelsContext.Provider>
}

export function useCannonBoltEmbeddingModels(): CannonBoltEmbeddingModelsContextValue {
  const context = useContext(CannonBoltEmbeddingModelsContext)
  if (!context) {
    throw new Error("useCannonBoltEmbeddingModels must be used within a CannonBoltEmbeddingModelsProvider")
  }
  return context
}
