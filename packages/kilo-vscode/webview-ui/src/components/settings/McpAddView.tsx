// kilocode_change - new file (CannonBolt AG-012): a form to add an MCP server from the MCP Servers subtab.
import { Component, Show, createSignal } from "solid-js"
import { TextField } from "@kilocode/kilo-ui/text-field"
import { Card } from "@kilocode/kilo-ui/card"
import { Button } from "@kilocode/kilo-ui/button"
import { IconButton } from "@kilocode/kilo-ui/icon-button"
import { Select } from "@kilocode/kilo-ui/select"

import { useLanguage } from "../../context/language"
import type { McpConfig } from "../../types/messages"
import { mcpAddConfig, validateMcpAdd, type McpAddErrors, type McpTransport } from "./mcp-add"

interface Props {
  /** Names already configured, which a new server may not reuse. */
  existing: string[]
  onBack: () => void
  onAdd: (name: string, config: McpConfig) => void
}

const McpAddView: Component<Props> = (props) => {
  const language = useLanguage()
  const [name, setName] = createSignal("")
  const [transport, setTransport] = createSignal<McpTransport>("local")
  const [command, setCommand] = createSignal("")
  const [args, setArgs] = createSignal("")
  const [url, setUrl] = createSignal("")
  const [errors, setErrors] = createSignal<McpAddErrors>({})

  const transports: McpTransport[] = ["local", "remote"]
  const transportLabel = (value: McpTransport) =>
    value === "local"
      ? language.t("settings.agentBehaviour.editMcp.transportLocal")
      : language.t("settings.agentBehaviour.editMcp.transportRemote")

  const nameError = () => {
    const error = errors().name
    if (error === "required") return language.t("settings.agentBehaviour.addMcp.name.required")
    if (error === "invalid") return language.t("settings.agentBehaviour.addMcp.name.invalid")
    if (error === "taken") return language.t("settings.agentBehaviour.addMcp.name.taken")
    return undefined
  }

  const add = () => {
    const fields = { name: name(), transport: transport(), command: command(), args: args(), url: url() }
    const found = validateMcpAdd(fields, props.existing)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    props.onAdd(fields.name.trim(), mcpAddConfig(fields))
  }

  const error = (text: string | undefined) => (
    <Show when={text}>
      <div
        style={{ color: "var(--vscode-errorForeground)", "font-size": "var(--kilo-font-size-11)", "margin-top": "4px" }}
      >
        {text}
      </div>
    </Show>
  )

  return (
    <div data-component="mcp-add-view">
      <div style={{ display: "flex", "align-items": "center", "margin-bottom": "16px" }}>
        <IconButton size="small" variant="ghost" icon="arrow-left" onClick={props.onBack} />
        <span style={{ "font-weight": "600", "font-size": "var(--kilo-font-size-14)", "margin-left": "8px" }}>
          {language.t("settings.agentBehaviour.addMcp")}
        </span>
      </div>

      <Card style={{ "margin-bottom": "12px" }}>
        <div data-slot="settings-row-label-title" style={{ "margin-bottom": "8px" }}>
          {language.t("settings.agentBehaviour.addMcp.name")}
        </div>
        <TextField value={name()} onChange={setName} data-field="name" />
        {error(nameError())}
      </Card>

      <Card style={{ "margin-bottom": "12px" }}>
        <div data-slot="settings-row-label-title" style={{ "margin-bottom": "8px" }}>
          {language.t("settings.agentBehaviour.addMcp.transport")}
        </div>
        <Select
          options={transports}
          current={transport()}
          value={(item: McpTransport) => item}
          label={transportLabel}
          onSelect={(item: McpTransport | undefined) => {
            if (!item) return
            setTransport(item)
            setErrors({})
          }}
        />
      </Card>

      <Show when={transport() === "local"}>
        <Card style={{ "margin-bottom": "12px" }}>
          <div data-slot="settings-row-label-title" style={{ "margin-bottom": "8px" }}>
            {language.t("settings.agentBehaviour.addMcp.command")}
          </div>
          <TextField
            value={command()}
            placeholder={language.t("settings.agentBehaviour.addMcp.command.placeholder")}
            onChange={setCommand}
            data-field="command"
          />
          {error(errors().command ? language.t("settings.agentBehaviour.addMcp.command.required") : undefined)}
        </Card>
        <Card style={{ "margin-bottom": "12px" }}>
          <div data-slot="settings-row-label-title" style={{ "margin-bottom": "4px" }}>
            {language.t("settings.agentBehaviour.addMcp.args")}
          </div>
          <div data-slot="settings-row-label-subtitle" style={{ "margin-bottom": "8px" }}>
            {language.t("settings.agentBehaviour.addMcp.args.help")}
          </div>
          <TextField
            value={args()}
            placeholder={language.t("settings.agentBehaviour.addMcp.args.placeholder")}
            multiline
            onChange={setArgs}
            data-field="args"
          />
        </Card>
      </Show>

      <Show when={transport() === "remote"}>
        <Card style={{ "margin-bottom": "12px" }}>
          <div data-slot="settings-row-label-title" style={{ "margin-bottom": "8px" }}>
            {language.t("settings.agentBehaviour.addMcp.url")}
          </div>
          <TextField
            value={url()}
            placeholder={language.t("settings.agentBehaviour.addMcp.url.placeholder")}
            onChange={setUrl}
            data-field="url"
          />
          {error(errors().url ? language.t("settings.agentBehaviour.addMcp.url.invalid") : undefined)}
        </Card>
      </Show>

      <div
        data-slot="settings-row-label-subtitle"
        style={{ "margin-bottom": "12px", "font-size": "var(--kilo-font-size-12)" }}
      >
        {language.t("settings.agentBehaviour.addMcp.help")}
      </div>

      <div style={{ display: "flex", gap: "8px", "justify-content": "flex-end" }}>
        <Button variant="ghost" size="small" onClick={props.onBack}>
          {language.t("common.cancel")}
        </Button>
        <Button variant="primary" size="small" onClick={add} data-action="add-mcp">
          {language.t("common.add")}
        </Button>
      </div>
    </div>
  )
}

export default McpAddView
