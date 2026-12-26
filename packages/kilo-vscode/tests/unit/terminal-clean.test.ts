// kilocode_change - new file (CannonBolt ED-024)
import { describe, expect, it } from "bun:test"
import { cleanTerminalOutput } from "../../src/services/terminal/clean"

const ESC = "\u001b"

describe("cleanTerminalOutput", () => {
  it("removes colours, window titles, links and shell marks", () => {
    const raw = `${ESC}]0;npm test\u0007${ESC}[1;31mFAIL${ESC}[0m ${ESC}]8;;https://a.example${ESC}\\docs${ESC}]8;;${ESC}\\\r\n${ESC}]633;D;1\u0007`
    expect(cleanTerminalOutput(raw)).toBe("FAIL docs")
  })

  it("keeps lines and gaps that Windows' console draws by moving the cursor", () => {
    expect(cleanTerminalOutput(`${ESC}[?25l${ESC}[5;1Hfirst${ESC}[6;1Ha${ESC}[4Cb${ESC}[K${ESC}[?25h`)).toBe(
      "first\na    b",
    )
  })

  it("keeps only the last state of a progress line", () => {
    expect(cleanTerminalOutput("10%\r50%\r100%\r\ndone\r\n")).toBe("100%\ndone")
  })

  it("applies backspaces and drops other control characters", () => {
    expect(cleanTerminalOutput("abx\u0008\u0008cd\u0000\u0007\te")).toBe("acd\te")
  })

  it("keeps indentation, other languages and single blank lines", () => {
    expect(cleanTerminalOutput("\r\n  ভুল: ファイル\r\n\r\n\r\n\r\n    ^\r\n\r\n")).toBe("  ভুল: ファイル\n\n    ^")
  })

  it("drops an escape sequence that was cut off", () => {
    expect(cleanTerminalOutput(`ok\r\n${ESC}[3`)).toBe("ok")
  })
})
