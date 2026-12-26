// kilocode_change - new file (CannonBolt ED-024): a message an editor action sends must not get lost.

/** After this the message stays in the chat box, for the user to send. */
const WAIT_MS = 180_000

/**
 * An action such as "Explain error" can be the first thing that opens the chat, before it is connected
 * or knows its model. The message then waits in the chat box, in sight, and is sent once the chat is
 * ready, unless the user changed the box. A message that can't be sent stays in the box.
 */
export function createTaskHold<T>(opts: {
  ready: () => boolean
  send: (task: T) => boolean
  /** Puts the message in the chat box. */
  show: (task: T) => void
  /** Whether the chat box holds this message and nothing else. */
  shown: (task: T) => boolean
  clear: () => void
  wait?: number
}) {
  const held = { task: undefined as T | undefined, until: 0 }

  return {
    add: (task: T) => {
      if (opts.ready()) {
        if (!opts.send(task)) opts.show(task)
        return
      }
      opts.show(task)
      held.task = task
      held.until = Date.now() + (opts.wait ?? WAIT_MS)
    },
    flush: () => {
      const task = held.task
      if (task === undefined || !opts.ready()) return
      held.task = undefined
      if (Date.now() > held.until || !opts.shown(task)) return
      opts.clear()
      if (!opts.send(task)) opts.show(task)
    },
  }
}
