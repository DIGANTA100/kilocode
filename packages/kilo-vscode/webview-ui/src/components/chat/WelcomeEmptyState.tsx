import { type Component, type JSX, For, Show } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { useSession } from "../../context/session"
import { useLanguage } from "../../context/language"
import { useServer } from "../../context/server" // kilocode_change
import { PromptSuggestions } from "./PromptSuggestions" // kilocode_change
import { recentSessions } from "../../context/session-utils"
import type { SessionInfo } from "../../types/messages"
import { formatRelativeDate } from "../../utils/date"

interface WelcomeEmptyStateProps {
  sessions?: () => SessionInfo[]
  onSelectSession?: (id: string) => void
  onShowHistory?: () => void
  footer?: JSX.Element
  /** Optional project name to show in the heading, e.g. "What should we work on in my-project?" */
  projectName?: () => string | undefined
}

/** CannonBolt logo mark — static SVG, no hover animation. */
export const KiloLogo = () => {
  const icons = (window as { ICONS_BASE_URI?: string }).ICONS_BASE_URI || ""

  // kilocode_change (CannonBolt UX-012): both marks are in the page and welcome.css shows the one for the
  // current theme, so switching between a dark and a light theme swaps the mark at once.
  return (
    <div class="kilo-logo">
      <div class="kilo-logo-layer kilo-logo-static">
        <img class="kilo-mark-dark" src={`${icons}/kilo-dark.svg`} alt="CannonBolt AI" />
        <img class="kilo-mark-light" src={`${icons}/kilo-light.svg`} alt="CannonBolt AI" />
      </div>
    </div>
  )
}

export const WelcomeEmptyState: Component<WelcomeEmptyStateProps> = (props) => {
  const session = useSession()
  const language = useLanguage()
  const server = useServer() // kilocode_change
  const recent = () => recentSessions(props.sessions?.() ?? session.sessions())

  const heading = () => {
    // kilocode_change start - CannonBolt: translated, and it names the project on its own
    const name = props.projectName?.() ?? server.workspaceDirectory().split(/[\\/]/).filter(Boolean).pop()
    return name ? language.t("welcome.heading.project", { project: name }) : language.t("welcome.heading")
    // kilocode_change end
  }

  return (
    <div class="message-list-empty">
      <KiloLogo />
      <h2 class="cb-welcome-heading">{heading()}</h2>
      {/* kilocode_change - CannonBolt */}
      <PromptSuggestions />
      <Show when={recent().length > 0 && props.onSelectSession}>
        <div class="recent-sessions">
          <span class="recent-sessions-label">{language.t("session.recent")}</span>
          <For each={recent()}>
            {(item) => (
              <button class="recent-session-item" onClick={() => props.onSelectSession?.(item.id)}>
                <span class="recent-session-title" dir="auto">
                  {item.title || language.t("session.untitled")}
                </span>
                <span class="recent-session-date">{formatRelativeDate(item.updatedAt)}</span>
              </button>
            )}
          </For>
          <Show when={props.onShowHistory}>
            <button class="show-history-btn" onClick={() => props.onShowHistory?.()}>
              <Icon name="history" size="small" />
              {language.t("session.showHistory")}
            </button>
          </Show>
        </div>
      </Show>
    </div>
  )
}
