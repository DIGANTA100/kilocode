// kilocode_change - new file (CannonBolt UX-010): small line illustrations for empty and error states
import { Match, Switch } from "solid-js"

/** What an empty or failed panel is about. Each kind has its own small drawing. */
export type EmptyArtKind = "providers" | "combos" | "usage" | "search" | "error"

/**
 * A 120×84 line drawing in the theme's colours (the `--cb-*` layer, which falls back to the design
 * tokens), so it follows Obsidian, Daylight and Mirage. Decorative: screen readers skip it, the
 * panel's title says what it means.
 */
export function EmptyArt(props: { kind: EmptyArtKind }) {
  return (
    <svg class="am-cc-art" data-art={props.kind} viewBox="0 0 120 84" width="120" height="84" aria-hidden="true">
      <Switch>
        <Match when={props.kind === "providers"}>
          {/* Two accounts and the plug that joins them to Gateway-Lite */}
          <rect class="am-cc-art-card" x="8" y="18" width="40" height="48" rx="8" />
          <rect class="am-cc-art-card" x="72" y="18" width="40" height="48" rx="8" />
          <path class="am-cc-art-line" d="M18 34h20M18 44h14M82 34h20M82 44h14" />
          <path class="am-cc-art-accent" d="M48 42h8m8 0h8" />
          <circle class="am-cc-art-dot" cx="60" cy="42" r="4" />
        </Match>
        <Match when={props.kind === "combos"}>
          {/* Three models stacked into one: when the top step fails, the next answers */}
          <rect class="am-cc-art-card" x="30" y="46" width="60" height="22" rx="7" />
          <rect class="am-cc-art-card" x="24" y="31" width="72" height="22" rx="7" />
          <rect class="am-cc-art-card am-cc-art-raised" x="18" y="16" width="84" height="22" rx="7" />
          <path class="am-cc-art-accent" d="M30 27h28" />
          <circle class="am-cc-art-dot" cx="88" cy="27" r="3.5" />
        </Match>
        <Match when={props.kind === "usage"}>
          {/* An empty chart waiting for its first request */}
          <path class="am-cc-art-line" d="M14 70h92M14 70V14" />
          <rect class="am-cc-art-card" x="26" y="50" width="12" height="20" rx="3" />
          <rect class="am-cc-art-card" x="46" y="38" width="12" height="32" rx="3" />
          <rect class="am-cc-art-card" x="66" y="56" width="12" height="14" rx="3" />
          <rect class="am-cc-art-card" x="86" y="30" width="12" height="40" rx="3" />
          <path class="am-cc-art-accent" d="M26 44l20-12 20 18 20-26" />
        </Match>
        <Match when={props.kind === "search"}>
          {/* A list with nothing in it, and the lens that looked */}
          <rect class="am-cc-art-card" x="12" y="14" width="64" height="56" rx="8" />
          <path class="am-cc-art-line" d="M24 30h40M24 42h28M24 54h34" />
          <circle class="am-cc-art-lens" cx="78" cy="50" r="15" />
          <path class="am-cc-art-accent" d="M89 61l15 15" />
        </Match>
        <Match when={props.kind === "error"}>
          {/* A link that came apart: something didn't answer */}
          <rect class="am-cc-art-card" x="10" y="30" width="38" height="24" rx="12" />
          <rect class="am-cc-art-card" x="72" y="30" width="38" height="24" rx="12" />
          <path class="am-cc-art-line" d="M48 42h4M68 42h4" />
          <path class="am-cc-art-accent" d="M58 22l-3 9 6 4-3 9M62 52l-2 6" />
        </Match>
      </Switch>
    </svg>
  )
}
