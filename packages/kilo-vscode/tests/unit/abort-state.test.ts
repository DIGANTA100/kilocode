import { describe, expect, it } from "bun:test"
import { createAbortState } from "../../webview-ui/src/context/abort-state"

describe("pending prompt abort state", () => {
  it("waits for the same submission to become cancellable", () => {
    const aborts = createAbortState()

    expect(aborts.request("draft", "idle", "message")).toBe(false)
    expect(aborts.update("draft", "busy")).toBe(true)
    expect(aborts.update("draft", "busy")).toBe(false)
    expect(aborts.update("draft", "idle")).toBe(false)
    expect(aborts.update("draft", "busy")).toBe(false)
  })

  // kilocode_change start - CannonBolt AG-021
  it("stops any session with its subagents, also before its turn starts", () => {
    const aborts = createAbortState()
    const message = (sessionID: string) => ({ type: "abort", sessionID, scope: "tree" })
    const pending = new Map([
      ["m1", "waiting"],
      ["m2", "other"],
    ])

    expect(aborts.stop("working", "busy", pending)).toEqual(message("working"))
    expect(aborts.update("working", "idle")).toBe(false)
    expect(aborts.update("working", "busy")).toBe(false)

    expect(aborts.stop("waiting", undefined, pending)).toEqual(message("waiting"))
    expect(aborts.update("waiting", "busy")).toBe(true)
    expect(aborts.update("other", "busy")).toBe(false)

    // Only its subagents run: nothing is recorded, so its own next turn is left alone.
    expect(aborts.stop("parent", "idle", pending)).toEqual(message("parent"))
    expect(aborts.update("parent", "busy")).toBe(false)
  })
  // kilocode_change end

  it("moves pending cancellation to the created session", () => {
    const aborts = createAbortState()

    expect(aborts.request("draft", "idle", "message")).toBe(false)
    aborts.move("draft", "session")

    expect(aborts.update("draft", "busy")).toBe(false)
    expect(aborts.update("session", "busy")).toBe(true)
  })

  it("does not retain cancellation after an idle terminal status", () => {
    const aborts = createAbortState()

    expect(aborts.request("session", "idle", "message")).toBe(false)
    expect(aborts.update("session", "idle")).toBe(false)
    expect(aborts.update("session", "busy")).toBe(false)
  })

  it("preserves pending cancellation across an immediate goal abort becoming idle", () => {
    const aborts = createAbortState()

    expect(aborts.request("session", "idle", "message", true)).toBe(false)
    expect(aborts.update("session", "idle")).toBe(false)
    expect(aborts.update("session", "idle")).toBe(false)
    aborts.finish("other")
    expect(aborts.update("other", "busy")).toBe(false)
    expect(aborts.update("session", "busy")).toBe(true)
    expect(aborts.update("session", "busy")).toBe(false)
    expect(aborts.update("session", "idle")).toBe(false)
    expect(aborts.update("session", "busy")).toBe(false)
  })

  it("clears preserved cancellation when its submission finishes before becoming busy", () => {
    const aborts = createAbortState()

    expect(aborts.request("session", "idle", "message")).toBe(false)
    expect(aborts.request("session", "idle", "message", true)).toBe(false)
    expect(aborts.update("session", "idle")).toBe(false)
    aborts.finish("message")
    expect(aborts.update("session", "busy")).toBe(false)
  })

  it("allows retrying an abort while the session remains active", () => {
    const aborts = createAbortState()

    expect(aborts.request("session", "busy")).toBe(true)
    expect(aborts.request("session", "busy")).toBe(true)
    expect(aborts.update("session", "idle")).toBe(false)
    expect(aborts.request("session", "busy")).toBe(true)
  })

  it("clears cancellation when the matching submission finishes", () => {
    const aborts = createAbortState()

    expect(aborts.request("session", "idle", "message")).toBe(false)
    aborts.finish("other")
    expect(aborts.update("session", "busy")).toBe(true)

    expect(aborts.update("session", "idle")).toBe(false)
    expect(aborts.request("session", "idle", "message")).toBe(false)
    aborts.finish("message")
    expect(aborts.update("session", "busy")).toBe(false)
  })

  it("preserves active destination state during duplicate draft migration", () => {
    const aborts = createAbortState()

    expect(aborts.request("draft", "idle", "message")).toBe(false)
    expect(aborts.request("session", "busy")).toBe(true)
    aborts.move("draft", "session")

    expect(aborts.request("session", "busy")).toBe(true)
  })
})
