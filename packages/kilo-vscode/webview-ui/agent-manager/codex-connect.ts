// kilocode_change - new file (CannonBolt PV-033): the OpenAI Codex sign-in session starts only when the person chooses Browser login

/** What Gateway-Lite answers when a Codex sign-in starts. */
export type CodexSession = { sessionId: string; authorizationUrl: string; expiresIn: number; redirectUri: string }

export interface CodexConnectIO {
  /** Starts a sign-in session (Gateway-Lite listens on OpenAI's callback port, the host opens the browser). */
  start: () => Promise<CodexSession | undefined>
  /** Ends a started session, so its callback port is free again. */
  cancel: (sessionId: string) => void
  /** What the dialog shows: the session, and whether it waits for the person to sign in. */
  show: (session: CodexSession | undefined, waiting: boolean) => void
}

/**
 * The Connect OpenAI Codex dialog. It opens on a choice and starts nothing: a sign-in session (and
 * OpenAI's page in the browser) starts only from Browser login. Import, Cancel and closing the dialog
 * end a started session, also one whose start is still on its way.
 */
export class CodexConnect {
  private session: CodexSession | undefined
  private starting = false
  /** Whether the person still wants the session that is starting. */
  private wanted = false

  constructor(private readonly io: CodexConnectIO) {}

  /** The dialog opens: nothing is started (one left from before is ended). */
  open(): void {
    this.end()
  }

  /** Browser login: start one session, unless one is started or starting (then it is wanted again). */
  async signIn(): Promise<void> {
    if (this.session) return
    if (this.starting) {
      this.wanted = true
      this.io.show(undefined, true)
      return
    }
    this.starting = true
    this.wanted = true
    this.io.show(undefined, true)
    let session: CodexSession | undefined
    try {
      session = await this.io.start()
    } finally {
      this.starting = false
    }
    if (!session) {
      if (this.wanted) this.io.show(undefined, false)
      this.wanted = false
      return
    }
    if (!this.wanted) {
      // Cancelled while it started: end it at once.
      this.io.cancel(session.sessionId)
      return
    }
    this.session = session
    this.io.show(session, true)
  }

  /** Import, Cancel or closing the dialog: a started session ends. */
  end(): void {
    this.wanted = false
    const session = this.session
    this.session = undefined
    if (session) this.io.cancel(session.sessionId)
    this.io.show(undefined, false)
  }

  /** The account was saved: Gateway-Lite already closed the session. */
  done(): void {
    this.wanted = false
    this.session = undefined
  }

  /** Whether a session is started or starting (for tests and the dialog). */
  get active(): boolean {
    return this.starting || this.session !== undefined
  }
}
