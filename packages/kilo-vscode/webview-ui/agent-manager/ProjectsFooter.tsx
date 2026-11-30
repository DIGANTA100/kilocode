/** @jsxImportSource solid-js */

import type { Component } from "solid-js"
import { Button } from "@kilocode/kilo-ui/button"
import { DropdownMenu } from "@kilocode/kilo-ui/dropdown-menu"
import { Icon } from "@kilocode/kilo-ui/icon"
import type { LanguageContextValue } from "../src/context/language"
import { useVSCode } from "../src/context/vscode"

interface ProjectsFooterProps {
  t: LanguageContextValue["t"]
  onNewSession?: () => void
  onCreate: () => void
  onAdd: () => void
  onClone: () => void
}

/** Stacked primary sidebar actions: New Session, nav rows, project actions, settings footer. */
export const ProjectsFooter: Component<ProjectsFooterProps> = (props) => {
  let footer: HTMLDivElement | undefined
  const vscode = useVSCode()

  const openSettings = (tab?: string) => {
    vscode.postMessage({ type: "openSettingsTab", tab: tab ?? "providers" })
  }

  return (
    <div class="am-projects-footer" ref={(el) => (footer = el)}>
      {props.onNewSession && (
        <Button
          variant="ghost"
          size="small"
          icon="plus"
          class="am-sidebar-action am-sidebar-action-primary"
          onClick={props.onNewSession}
        >
          <span class="am-project-label">{props.t("agentManager.session.new")}</span>
        </Button>
      )}

      {/* ADE-style nav rows: Providers, Combos, Usage */}
      <div class="am-sidebar-nav-section">
        <button class="am-sidebar-nav-row" onClick={() => window.dispatchEvent(new Event("cannonbolt:providers:open"))}>
          <Icon name="providers" size="small" /><span>Providers</span>
        </button>
        <button class="am-sidebar-nav-row" onClick={() => openSettings("combos")}>
          <Icon name="layers" size="small" /><span>Combos</span>
        </button>
        <button class="am-sidebar-nav-row" onClick={() => openSettings("usage")}>
          <Icon name="clock" size="small" /><span>Usage</span>
        </button>
      </div>

      <DropdownMenu gutter={4} placement="bottom-start" getAnchorRect={() => footer?.getBoundingClientRect()}>
        <DropdownMenu.Trigger as={Button} variant="ghost" size="small" icon="folder-add-left" class="am-sidebar-action am-project-add">
          <span class="am-project-label">{props.t("agentManager.project.add")}</span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content class="am-split-menu">
            <DropdownMenu.Item onSelect={props.onAdd}>
              <Icon name="folder" size="small" />
              <DropdownMenu.ItemLabel>{props.t("agentManager.project.openLocal")}</DropdownMenu.ItemLabel>
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={props.onClone}>
              <Icon name="download" size="small" />
              <DropdownMenu.ItemLabel>{props.t("agentManager.project.clone")}</DropdownMenu.ItemLabel>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu>
      <Button variant="ghost" size="small" icon="plus" class="am-sidebar-action am-project-create" onClick={props.onCreate}>
        <span class="am-project-label">{props.t("agentManager.project.new")}</span>
      </Button>
    </div>
  )
}
