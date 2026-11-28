# Dedicated Output Channel

**Priority:** P2

Agent Manager has its own output channel. No general "CannonBolt AI" output channel exists.

## Remaining Work

- Create `vscode.window.createOutputChannel("CannonBolt AI")` during activation
- Centralized logging utility with log levels (debug, info, warn, error)
- Route all `[CannonBolt New]` log messages to this channel
- Dispose on deactivation
- Migrate existing `console.log("[CannonBolt New] ...")` calls to the logger
