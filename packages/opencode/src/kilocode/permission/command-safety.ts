// kilocode_change - new file (CannonBolt SC-010): commands the agent never runs, and what to say about risky ones
import path from "path"

/**
 * Reads a shell command and answers two questions:
 *
 * - `block`: does it wipe a disk, a home or system folder, or a registry hive? Then it never runs,
 *   whatever the permission rules, saved approvals or auto-approve say.
 * - `risks`: does it use the network, install software, or run a script from the internet? The
 *   permission rules decide whether to ask; the approval card says why it matters.
 *
 * It catches a model's mistake, not a determined attacker: a script file, another language
 * (`python -c`), or a path built at run time can't be judged from the text.
 */
export namespace CommandSafety {
  export type Kind = "bash" | "powershell" | "cmd"
  /** Most serious first. */
  const RISKS = ["remoteScript", "install", "network"] as const
  export type Risk = (typeof RISKS)[number]
  export type Context = {
    /** Where the command starts; relative paths resolve from here. */
    cwd: string
    home: string
    shell: Kind
    /** Windows paths: drive letters, and names compared without case. */
    windows: boolean
  }
  export type Verdict = { block?: string; risks: Risk[] }

  /** How many shells may be nested (`bash -c "sh -c ..."`) before reading stops. */
  const DEPTH = 8
  /** Stands for text only known at run time, such as a command substitution. */
  const UNKNOWN = "\u0000"

  export function kind(shell: unknown): Kind {
    if (shell === "pwsh" || shell === "powershell") return "powershell"
    if (shell === "cmd") return "cmd"
    return "bash"
  }

  // ---------------------------------------------------------------------------------------------
  // Reading: split a command line into simple commands, the way the given shell would.

  type Command = {
    words: string[]
    /** Files the output is redirected to. */
    writes: string[]
    /** Text given on standard input: a heredoc body or a here-string. */
    stdin?: string
    /** Receives the previous command's output. */
    piped: boolean
    /** How many brackets it is in: a folder change inside a subshell ends with it. */
    level: number
  }
  type Prior = Pick<Command, "words" | "stdin">

  /** The text up to the bracket that closes the one before `start`, quotes respected. */
  function enclosed(src: string, start: number) {
    let depth = 1
    let quote = ""
    for (let i = start; i < src.length; i++) {
      const ch = src[i]
      if (quote) {
        if (ch === "\\" && quote === '"') i++
        else if (ch === quote) quote = ""
        continue
      }
      if (ch === "'" || ch === '"') quote = ch
      else if (ch === "\\") i++
      else if (ch === "(") depth++
      else if (ch === ")" && --depth === 0) return { text: src.slice(start, i), end: i }
    }
    return { text: src.slice(start), end: src.length }
  }

  /** Commands in the `$(...)` parts of text the shell expands, such as an unquoted heredoc. */
  function substitutions(text: string, shell: Kind, nesting: number) {
    const out: Command[] = []
    for (let at = text.indexOf("$("); at >= 0; ) {
      const inner = enclosed(text, at + 2)
      out.push(...read(inner.text, shell, nesting))
      at = text.indexOf("$(", inner.end)
    }
    return out
  }

  function read(src: string, shell: Kind, nesting = 0): Command[] {
    if (nesting > 40) return []
    const deeper = nesting + 1
    const out: Command[] = []
    const nested: Command[] = []
    const heredocs: Array<{ end: string; command: Command; expand: boolean; tabs: boolean }> = []
    const escape = shell === "bash" ? "\\" : shell === "powershell" ? "`" : "^"
    let level = 0
    let current: Command = { words: [], writes: [], piped: false, level }
    let word: string | undefined
    let quoted = false
    let target: "write" | "read" | "text" | "heredoc" | undefined
    let tabs = false

    const add = (text: string) => {
      word = (word ?? "") + text
    }
    const flush = () => {
      if (word === undefined) return
      if (!target) current.words.push(word)
      if (target === "write") current.writes.push(word)
      if (target === "text") current.stdin = word
      if (target === "heredoc") heredocs.push({ end: word, command: current, expand: !quoted, tabs })
      target = undefined
      word = undefined
      quoted = false
    }
    const finish = (piped = false) => {
      flush()
      target = undefined
      if (current.words.length > 0 || current.writes.length > 0) out.push(current)
      current = { words: [], writes: [], piped, level }
    }

    for (let i = 0; i < src.length; i++) {
      const ch = src[i]
      const next = src[i + 1]

      // PowerShell here-strings and block comments.
      if (shell === "powershell" && ch === "@" && (next === "'" || next === '"')) {
        const body = /^\r?\n([\s\S]*?)\r?\n['"]@/.exec(src.slice(i + 2))
        if (body) {
          if (next === '"') nested.push(...substitutions(body[1], shell, deeper))
          add(body[1])
          i += 1 + body[0].length
          continue
        }
      }
      if (shell === "powershell" && ch === "<" && next === "#") {
        const end = src.indexOf("#>", i + 2)
        i = end < 0 ? src.length : end + 1
        continue
      }

      if (ch === "'" && shell !== "cmd") {
        const end = src.indexOf("'", i + 1)
        quoted = true
        add(src.slice(i + 1, end < 0 ? src.length : end))
        i = end < 0 ? src.length : end
        continue
      }
      if (ch === '"') {
        quoted = true
        add("")
        for (i++; i < src.length && src[i] !== '"'; i++) {
          if (src[i] === escape && shell !== "cmd" && i + 1 < src.length) {
            // Bash keeps the backslash before ordinary characters: "C:\Users".
            if (shell === "bash" && !'"\\$`\n'.includes(src[i + 1])) add("\\")
            i++
            if (src[i] !== "\n") add(src[i])
            continue
          }
          if (src[i] === "$" && src[i + 1] === "(" && shell !== "cmd") {
            const inner = enclosed(src, i + 2)
            nested.push(...read(inner.text, shell, deeper))
            add(UNKNOWN)
            i = inner.end
            continue
          }
          if (src[i] === "`" && shell === "bash") {
            const end = src.indexOf("`", i + 1)
            nested.push(...read(src.slice(i + 1, end < 0 ? src.length : end), shell, deeper))
            add(UNKNOWN)
            i = end < 0 ? src.length : end
            continue
          }
          add(src[i])
        }
        continue
      }

      if (ch === escape && next !== undefined) {
        i++
        if (next === "\r" && src[i + 1] === "\n") i++
        else if (next !== "\n") add(next)
        continue
      }
      if (ch === "`" && shell === "bash") {
        const end = src.indexOf("`", i + 1)
        nested.push(...read(src.slice(i + 1, end < 0 ? src.length : end), shell, deeper))
        add(UNKNOWN)
        i = end < 0 ? src.length : end
        continue
      }
      if (ch === "$" && next === "(" && shell !== "cmd") {
        const inner = enclosed(src, i + 2)
        nested.push(...read(inner.text, shell, deeper))
        add(UNKNOWN)
        i = inner.end
        continue
      }
      if (ch === "$" && next === "{" && shell !== "cmd") {
        const end = src.indexOf("}", i)
        add(src.slice(i, end < 0 ? src.length : end + 1))
        i = end < 0 ? src.length : end
        continue
      }

      if (ch === "#" && word === undefined && shell !== "cmd") {
        const end = src.indexOf("\n", i)
        i = (end < 0 ? src.length : end) - 1
        continue
      }
      if (ch === "\n") {
        finish()
        for (const doc of heredocs.splice(0)) {
          const lines: string[] = []
          while (i < src.length) {
            const end = src.indexOf("\n", i + 1)
            const line = src.slice(i + 1, end < 0 ? src.length : end).replace(/\r$/, "")
            i = end < 0 ? src.length : end
            if ((doc.tabs ? line.replace(/^\t+/, "") : line) === doc.end) break
            lines.push(line)
          }
          doc.command.stdin = lines.join("\n")
          if (doc.expand) nested.push(...substitutions(doc.command.stdin, shell, deeper))
        }
        continue
      }
      if (ch === " " || ch === "\t" || ch === "\r") {
        flush()
        continue
      }
      if (ch === ";") {
        if (shell === "cmd") flush()
        else finish()
        continue
      }
      if (ch === "|") {
        const or = next === "|"
        if (or || next === "&") i++
        finish(!or)
        continue
      }
      if (ch === "&") {
        if (next === ">") continue // `&>file`: the next character starts the redirection
        if (next === "&") i++
        finish()
        continue
      }
      if (ch === "<" || ch === ">") {
        if (word !== undefined && /^[\d*]$/.test(word) && !quoted) word = undefined
        flush()
        if (next === "(" && shell === "bash") {
          const inner = enclosed(src, i + 2)
          nested.push(...read(inner.text, shell, deeper))
          current.words.push(UNKNOWN)
          i = inner.end
          continue
        }
        if (ch === ">") {
          if (next === ">" || next === "|") i++
          target = "write"
          if (src[i + 1] === "&") {
            i++
            const copy = /^[\d-]+/.exec(src.slice(i + 1))
            if (copy) {
              i += copy[0].length
              target = undefined
            }
          }
          continue
        }
        target = "read"
        if (shell === "bash" && src.startsWith("<<<", i)) {
          i += 2
          target = "text"
          continue
        }
        if (shell === "bash" && next === "<") {
          i++
          tabs = src[i + 1] === "-"
          if (tabs) i++
          target = "heredoc"
        }
        continue
      }
      // Groups, subshells and script blocks: what is inside is a command of its own.
      if (ch === "(" || ch === ")") {
        flush()
        level = Math.max(0, level + (ch === "(" ? 1 : -1))
        finish()
        continue
      }
      if ((ch === "{" || ch === "}") && shell === "powershell") {
        finish()
        continue
      }
      if (word === undefined && (ch === "}" || (ch === "{" && /\s/.test(next ?? " ")))) {
        finish()
        continue
      }
      add(ch)
    }
    finish()
    return [...out, ...nested]
  }

  // ---------------------------------------------------------------------------------------------
  // Paths

  const SYSTEM = new Set([
    ..."/bin /boot /dev /etc /lib /lib64 /opt /proc /sbin /srv /sys /usr /usr/bin /usr/lib /usr/local /usr/sbin /var".split(
      " ",
    ),
    ..."/applications /library /system /private /volumes".split(" "),
  ])
  const SYSTEM_WINDOWS = /^[a-z]:\/(windows(\/(system32|syswow64|winsxs))?|program files( \(x86\))?|programdata)$/

  function expand(text: string, ctx: Context) {
    const drive = /^[a-z]:/i.exec(ctx.home)?.[0] ?? "C:"
    return text
      .replace(/^~(?=$|[\\/])/, () => ctx.home)
      .replace(/%([^%]+)%|\$\{(?:env:)?(\w+)\}|\$(?:env:)?(\w+)/gi, (_, a, b, c) => {
        const name = String(a ?? b ?? c).toLowerCase()
        if (name === "home" || name === "userprofile") return ctx.home
        if (name === "homepath") return ctx.home.replace(/^[a-z]:/i, "")
        if (name === "homedrive" || name === "systemdrive") return drive
        if (name === "systemroot" || name === "windir") return `${drive}/Windows`
        if (name === "programfiles") return `${drive}/Program Files`
        if (name === "programdata") return `${drive}/ProgramData`
        if (name === "pwd" || name === "cd") return ctx.cwd || UNKNOWN
        return UNKNOWN
      })
  }

  /** An absolute, comparable path, and whether the text named everything inside it (`/*`). */
  function locate(text: string, ctx: Context) {
    const full = expand(text, ctx)
    if (full.includes(UNKNOWN)) return
    const plain = full
      .replace(/^.*FileSystem::/i, "")
      .replaceAll("\\", "/")
      .replace(/^\/\/[?.]\/(?=[a-z]:)/i, "")
      .replace(/^\/(?:mnt|cygdrive)\/([a-z])(?=\/|$)/i, "$1:")
    const drive = ctx.windows ? plain.replace(/^\/([a-z])(?=\/|$)/i, "$1:") : plain
    const rooted = /^[a-z]:/i.test(drive) || drive.startsWith("/")
    const base = ctx.cwd.replaceAll("\\", "/")
    if (!rooted && !base) return
    const parts = (rooted ? drive : `${base}/${drive}`).split("/")
    let all = false
    while (parts.length > 1 && /^(\*\*?|\*\.\*|\.\*|\.\[.*\]\*|\{.*\*.*\}|)$/.test(parts[parts.length - 1])) {
      if (parts.pop()) all = true
    }
    const joined = path.posix.normalize(parts.join("/") || "/")
    const clean = joined.length > 1 ? joined.replace(/\/$/, "") : joined
    const file = /^[a-z]:$/i.test(clean) ? `${clean}/` : clean
    return { file: ctx.windows || /^[a-z]:/i.test(file) ? file.toLowerCase() : file, all }
  }

  /** What would be lost if this folder were deleted, or nothing when it is an ordinary one. */
  function precious(file: string, ctx: Context) {
    const home = locate(ctx.home, { ...ctx, cwd: "/" })?.file
    if (file === "/" || /^[a-z]:\/$/.test(file)) return "a whole drive"
    if (file === home) return "your home folder"
    if (home?.startsWith(`${file}/`)) return "the folder that holds your home folder"
    if (file === "/root" || /^(?:[a-z]:)?\/(?:home|users)(?:\/[^/]+)?$/i.test(file)) return "a home folder"
    if (SYSTEM.has(file.toLowerCase()) || SYSTEM_WINDOWS.test(file)) return "a system folder"
    return undefined
  }

  const DISK = /^\/dev\/(?:[shv]d[a-z]|xvd[a-z]|nvme\d|mmcblk\d|r?disk\d|disk\/by-|mapper\/|dm-\d|md\d)/i
  const DISK_WINDOWS = /^[\\/]{2}[.?][\\/](?:physicaldrive\d|[a-z]:?$)/i
  const disk = (text: string) => DISK.test(text) || DISK_WINDOWS.test(text)

  // ---------------------------------------------------------------------------------------------
  // Commands that are never run

  /** `Format-Volume`, `C:\Windows\System32\format.com` and `/sbin/mkfs.ext4` by their plain name. */
  function named(word: string) {
    return (word.split(/[\\/]/).pop() ?? "")
      .replace(/^@/, "")
      .toLowerCase()
      .replace(/\.(?:exe|com|cmd|bat)$/, "")
  }

  const flag = (word: string) => /^-/.test(word)
  /** cmd switches: `/s`, `/q`, `/fs:ntfs`, and `//s` as Git Bash needs it written. */
  const slash = (word: string) => /^\/{1,2}[a-z?]+(?::.*)?$/i.test(word)

  const VALUE = /^-(?:exclude|include|filter|erroraction|ea|errorvariable|ev|outvariable|ov|stream|credential)$/i
  const FILTERED = /^-(?:include|filter|whatif|wi)\b/i

  /** Folders a delete command names, with cmd and PowerShell switches left out. */
  function targets(args: string[], cmd: boolean) {
    const out: string[] = []
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]
      if (VALUE.test(arg)) {
        i++
        continue
      }
      const named = /^-(?:path|literalpath|lp|pspath):(.+)$/i.exec(arg)
      if (named) out.push(...named[1].split(","))
      if (flag(arg) || (cmd && slash(arg))) continue
      out.push(arg, ...(arg.includes(",") ? arg.split(",") : []))
    }
    return out.filter(Boolean)
  }

  const HIVE =
    "(?:hklm|hkcu|hkcr|hku|hkcc|hkey_local_machine|hkey_current_user|hkey_classes_root|hkey_users|hkey_current_config)"
  const KEYS =
    "(?:software(?:/(?:microsoft(?:/windows(?:/currentversion)?|/windows nt(?:/currentversion)?)?|classes|policies|wow6432node))?" +
    "|system(?:/(?:currentcontrolset|controlset\\d+)(?:/(?:services|control|enum))?)?" +
    "|sam|security|hardware|bcd00000000|environment|control panel)"
  const REGISTRY = new RegExp(`^${HIVE}:?(?:/${KEYS})?$`, "i")

  function hive(text: string) {
    const key = text
      .replace(/^.*Registry::/i, "")
      .replaceAll("\\", "/")
      .replace(/(?:\/\*?)+$/, "")
    return REGISTRY.test(key)
  }

  const erase = (what: string) => `it erases ${what}`
  const remove = (what: string) => `it deletes ${what}`

  function removal(args: string[], ctx: Context, input: { recursive: boolean; cmd: boolean }) {
    for (const target of targets(args, input.cmd)) {
      if (disk(target)) return erase("a disk")
      if (hive(target) && /:|^registry/i.test(target)) return remove("a main branch of the Windows registry")
      const place = locate(target, ctx)
      if (!place || (!input.recursive && !place.all)) continue
      const what = precious(place.file, ctx)
      if (what) return remove(what)
    }
    return undefined
  }

  const GCI = new Set(["get-childitem", "gci", "ls", "dir", "get-item", "gi"])
  const DELETE = {
    bash: new Set<string>(),
    cmd: new Set(["rd", "rmdir", "del", "erase"]),
    powershell: new Set(["remove-item", "ri", "rm", "rd", "rmdir", "del", "erase"]),
  }
  const FIND_FILTER =
    /^-(?:i?name|i?path|i?regex|i?wholename|[mca]time|[mca]min|newer.*|size|empty|user|group|perm|inum)$/

  function block(words: string[], command: Command, previous: Prior | undefined, ctx: Context): string | undefined {
    const name = named(words[0] ?? "")
    const args = words.slice(1)
    const lower = args.map((arg) => arg.toLowerCase())
    const sub = lower.find((arg) => !flag(arg) && !slash(arg))

    if (command.writes.some(disk)) return erase("a disk")

    if (name === "format" && args.some((arg) => /^[a-z]:(?:[\\/]?|\/(?:q|x|y|v|fs)\b.*)$/i.test(arg)))
      return erase("a drive")
    if (name === "diskpart") return "it can erase disks and partitions"
    if (/^(?:format-volume|clear-disk|initialize-disk|remove-partition|reset-physicaldisk)$/.test(name))
      return erase("a drive")
    if (/^(?:mkfs(?:\..+)?|mke2fs|mkswap|newfs.*|wipefs|blkdiscard|shred)$/.test(name)) {
      if (name === "wipefs" && !lower.some((arg) => arg === "--all" || /^-[a-z]*a/.test(arg))) return undefined
      if (args.some((arg) => disk(arg) || (/^\/dev\/./.test(arg) && !/^\/dev\/(?:loop|ram|null|zero|shm)/.test(arg))))
        return erase("a disk")
    }
    if (name === "dd" && args.some((arg) => arg.startsWith("of=") && disk(arg.slice(3)))) return erase("a disk")
    if (
      /^(?:tee|cp|copy|copy-item|cpi|mv)$/.test(name) &&
      args.length > 0 &&
      args.slice(name === "tee" ? 0 : -1).some(disk)
    )
      return erase("a disk")
    if (/^(?:sgdisk|sfdisk)$/.test(name) && args.some((arg) => /^(?:-Z|-o|-z|--zap.*|--clear|--delete)$/.test(arg)))
      return erase("a disk's partitions")
    if (name === "parted" && lower.some((arg) => /\b(?:mklabel|mktable|rm)\b/.test(arg)))
      return erase("a disk's partitions")
    if (
      name === "diskutil" &&
      lower.some((arg) =>
        /^(?:erase.+|partitiondisk|zerodisk|randomdisk|secureerase|reformat|deletecontainer|deletevolume)$/.test(arg),
      )
    )
      return erase("a disk")

    if (
      (name === "vssadmin" && sub === "delete") ||
      (name === "wmic" && sub === "shadowcopy" && lower.includes("delete"))
    )
      return remove("Windows' restore points")
    if (name === "wbadmin" && sub === "delete") return remove("Windows' backups")

    if (name === "reg" && sub === "delete") {
      const one = lower.some((arg) => /^\/{1,2}v$/.test(arg))
      if (!one && args.some(hive)) return remove("a main branch of the Windows registry")
      return undefined
    }

    if (DELETE[ctx.shell].has(name)) {
      if (args.some((arg) => FILTERED.test(arg))) return undefined
      const cmd = ctx.shell === "cmd"
      const recursive = cmd
        ? lower.some((arg) => /^\/.*\/?s(?:$|\/)/.test(arg) && /(?:^|\/)s(?:$|\/)/.test(arg))
        : lower.some(
            (arg) => /^-r(?:e|ec|ecu|ecur|ecurs|ecurse)?(?::|$)/.test(arg) || /^-(?:rf|fr|-recursive)$/.test(arg),
          )
      const own = removal(args, ctx, { recursive, cmd })
      if (own) return own
      // `Get-ChildItem ~ -Recurse | Remove-Item -Recurse`
      if (command.piped && previous && targets(args, cmd).length === 0 && GCI.has(named(previous.words[0] ?? ""))) {
        const listed = previous.words.slice(1)
        if (listed.some((arg) => /^-(?:include|filter|exclude|name)\b/i.test(arg))) return undefined
        return removal(listed, ctx, { recursive: true, cmd })
      }
      return undefined
    }
    if (name === "rm") {
      const recursive = args.some((arg) => arg === "--recursive" || /^-[a-z]*r/i.test(arg.replace(/^--.*/, "")))
      return removal(args, ctx, { recursive, cmd: false })
    }
    if (name === "srm" || name === "trash") return removal(args, ctx, { recursive: true, cmd: false })
    if (name === "find") {
      const first = args.findIndex(flag)
      const tests = first < 0 ? [] : args.slice(first)
      if (tests.some((arg) => FIND_FILTER.test(arg))) return undefined
      const at = tests.findIndex((arg) => /^-(?:exec|execdir|ok|okdir)$/.test(arg))
      if (!tests.includes("-delete") && !(at >= 0 && /^(?:rm|srm)$/.test(named(tests[at + 1] ?? "")))) return undefined
      return removal(first === 0 ? ["."] : args.slice(0, first), ctx, { recursive: true, cmd: false })
    }
    if (/^(?:chmod|chown|chgrp)$/.test(name) && args.some((arg) => arg === "--recursive" || /^-[a-zA-Z]*R/.test(arg))) {
      for (const target of targets(args, false).slice(1)) {
        const place = locate(target, ctx)
        const what = place && precious(place.file, ctx)
        // `chown -R me /usr/local` is a normal repair.
        if (place && /^\/(?:usr\/local|opt|srv)$/.test(place.file)) continue
        if (what === "a whole drive" || what === "a system folder") return `it changes the permissions of ${what}`
      }
    }
    return undefined
  }

  // ---------------------------------------------------------------------------------------------
  // Commands worth a word in the approval card

  const NETWORK = new Set(
    (
      "curl wget wget2 aria2c http https xh iwr irm invoke-webrequest invoke-restmethod start-bitstransfer bitsadmin " +
      "ssh scp sftp ftp tftp telnet nc ncat netcat socat gh glab aws gcloud az kubectl helm"
    ).split(" "),
  )
  const GIT = new Set(["clone", "fetch", "pull", "push", "ls-remote", "submodule", "send-email"])
  const DOWNLOAD = new Set(["curl", "wget", "iwr", "irm", "invoke-webrequest", "invoke-restmethod"])
  const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "fish"])
  const POWERSHELL = new Set(["powershell", "pwsh"])
  const RUNNERS = new Set([
    ...SHELLS,
    ...POWERSHELL,
    "iex",
    "invoke-expression",
    "python",
    "python3",
    "node",
    "perl",
    "ruby",
  ])

  const JS = "install i ci add update upgrade up create init dlx exec x link"
  const INSTALL: Record<string, string> = {
    npm: JS,
    pnpm: JS,
    yarn: JS,
    bun: "install i ci add update upgrade create x link",
    deno: "install add",
    pip: "install download",
    pip3: "install download",
    pipx: "install run upgrade",
    uv: "add sync pip tool run",
    poetry: "add install update",
    pdm: "add install update",
    conda: "install create update",
    mamba: "install create update",
    cargo: "install add",
    go: "install get",
    gem: "install update",
    bundle: "install update add",
    composer: "install require update",
    dotnet: "add tool restore workload",
    nuget: "install restore",
    winget: "install upgrade import",
    choco: "install upgrade",
    scoop: "install update",
    brew: "install upgrade reinstall tap",
    apt: "install upgrade full-upgrade dist-upgrade",
    "apt-get": "install upgrade dist-upgrade",
    dnf: "install upgrade update",
    yum: "install upgrade update",
    zypper: "install in update up",
    apk: "add upgrade",
    snap: "install refresh",
    flatpak: "install update",
    rustup: "install update toolchain component target",
  }
  const ALWAYS_INSTALL = new Set("npx bunx pnpx uvx msiexec install-module install-package install-script".split(" "))
  const TAKES_VALUE = /^(?:-C|--prefix|--filter|-F|--cwd|--dir|-w|--workspace|--directory|--project)$/

  function subcommand(args: string[]) {
    for (let i = 0; i < args.length; i++) {
      if (TAKES_VALUE.test(args[i])) i++
      else if (!flag(args[i])) return args[i].toLowerCase()
    }
    return undefined
  }

  /** Seen on the way: a download, and a program run on text only known at run time. */
  type Sign = Risk | "download" | "dynamic"

  function risks(words: string[], command: Command, previous: Prior | undefined): Sign[] {
    const name = named(words[0] ?? "")
    const args = words.slice(1)
    const sub = subcommand(args)
    const python =
      /^(?:python3?|py)$/.test(name) && args[0] === "-m" && /^pip3?$/.test(args[1] ?? "") && args[2] === "install"
    const installs =
      python ||
      ALWAYS_INSTALL.has(name) ||
      (name === "yarn" && args.every((arg) => /^--(?:frozen|immutable|prod|pure|check)/.test(arg))) ||
      (name === "pacman" && args.some((arg) => /^-S/.test(arg))) ||
      (/^(?:cannonbolt|code|codium)$/.test(name) && args.includes("--install-extension")) ||
      (!!sub && Object.hasOwn(INSTALL, name) && INSTALL[name].split(" ").includes(sub))
    const network =
      NETWORK.has(name) ||
      (name === "git" && ((!!sub && GIT.has(sub)) || (sub === "remote" && args.includes("update")))) ||
      (/^(?:docker|podman)$/.test(name) && !!sub && ["pull", "push", "login"].includes(sub)) ||
      (name === "rsync" && args.some((arg) => /^[^/\\]{2,}:|^rsync:/.test(arg))) ||
      (name === "certutil" && args.some((arg) => /urlcache/i.test(arg)))
    // `curl … | sh`, and `sh -c "$(curl …)"`, `sh <(curl …)` or `iex (iwr …)`.
    const runner = RUNNERS.has(name)
    const remote = command.piped && runner && !!previous && DOWNLOAD.has(named(previous.words[0] ?? ""))
    const dynamic = runner && (args.some((arg) => arg.includes(UNKNOWN)) || (!command.piped && args.length === 0))
    return [
      ...(DOWNLOAD.has(name) ? (["download"] as const) : []),
      ...(dynamic ? (["dynamic"] as const) : []),
      ...(remote ? (["remoteScript"] as const) : []),
      ...(installs ? (["install"] as const) : []),
      ...(network ? (["network"] as const) : []),
    ]
  }

  // ---------------------------------------------------------------------------------------------
  // Wrappers: commands that run another command

  const KEYWORD = /^(?:do|then|else|elif|if|while|until|!|time|\{|&|\.|try|finally)$/
  const ASSIGN = /^[A-Za-z_]\w*\+?=/
  /** Wrappers, with the options that take a value of their own. */
  const WRAPPERS: Record<string, RegExp> = {
    sudo: /^-[ugpChrtTDR]$/,
    doas: /^-[uC]$/,
    env: /^-[uCS]$/,
    nohup: /^$/,
    nice: /^-n$/,
    ionice: /^-[cnp]$/,
    command: /^$/,
    builtin: /^$/,
    exec: /^-a$/,
    setsid: /^$/,
    stdbuf: /^-[ioe]$/,
    timeout: /^-[ks]$/,
    xargs: /^-[aEIiLlnPsd]$/,
    call: /^$/,
    busybox: /^$/,
    winpty: /^$/,
    gsudo: /^-u$/,
  }

  type Inner = { words: string[] } | { text: string; shell: Kind }

  /** Words back into a command line, quoted where the shell would otherwise split them. */
  function join(words: string[]) {
    return words.map((word, i) => (i > 0 && /\s/.test(word) ? `"${word}"` : word)).join(" ")
  }

  function decode(text: string) {
    return Buffer.from(text, "base64").toString("utf16le")
  }

  /** The command a wrapper runs, if this is one. */
  function unwrap(words: string[], command: Command, previous: Prior | undefined, shell: Kind): Inner | undefined {
    const name = named(words[0] ?? "")
    const args = words.slice(1)

    if (Object.hasOwn(WRAPPERS, name)) {
      let i = 0
      while (i < args.length && (flag(args[i]) || (name !== "xargs" && ASSIGN.test(args[i])))) {
        i += WRAPPERS[name].test(args[i]) ? 2 : 1
      }
      if (name === "timeout") i++
      return { words: args.slice(i) }
    }
    if (name === "eval" || name === "iex" || name === "invoke-expression") {
      const text = args.filter((arg) => !/^-command$/i.test(arg)).join(" ")
      return { text, shell }
    }
    if (name === "cmd") {
      const at = args.findIndex((arg) => /^\/{1,2}[ckr]/i.test(arg))
      if (at < 0) return undefined
      const attached = args[at].replace(/^\/{1,2}[ckr]/i, "")
      return { text: join([attached, ...args.slice(at + 1)].filter(Boolean)), shell: "cmd" }
    }
    if (POWERSHELL.has(name)) {
      const encoded = args.findIndex((arg) => /^-e(?:c|n|nc.*)?$/i.test(arg))
      if (encoded >= 0) return { text: decode(args[encoded + 1] ?? ""), shell: "powershell" }
      const at = args.findIndex((arg) => /^-c(?:o|om.*)?$/i.test(arg))
      if (at >= 0) return { text: join(args.slice(at + 1)), shell: "powershell" }
      const first = args.findIndex((arg, i) => !flag(arg) && !/^-(?:ex|ep|w|v|psc|o|i|f)/i.test(args[i - 1] ?? ""))
      if (first >= 0 && !args.some((arg) => /^-f/i.test(arg)))
        return { text: join(args.slice(first)), shell: "powershell" }
      return piped(command, previous, "powershell")
    }
    if (SHELLS.has(name) || name === "su") {
      const at = args.findIndex((arg) => /^-[a-z]*c$/.test(arg))
      if (at >= 0) return { text: args[at + 1] ?? "", shell: "bash" }
      return args.some((arg) => !flag(arg)) ? undefined : piped(command, previous, "bash")
    }
    if (name === "wsl") {
      const at = args.findIndex((arg) => arg === "-e" || arg === "--exec" || arg === "--")
      return { text: join(args.slice(at + 1)), shell: "bash" }
    }
    if (name === "ssh") {
      const host = args.findIndex((arg, i) => !flag(arg) && !/^-[bcDEeFIiJLlmOopQRSWw]$/.test(args[i - 1] ?? ""))
      return host >= 0 && host + 1 < args.length ? { text: args.slice(host + 1).join(" "), shell: "bash" } : undefined
    }
    // `start "title" /wait format q:`
    if (name === "start" && shell !== "powershell") {
      const first = args.findIndex((arg, i) => arg !== "" && !slash(arg) && !/^\/{1,2}d$/i.test(args[i - 1] ?? ""))
      return first < 0 ? undefined : { words: args.slice(first) }
    }
    // `Start-Process format -ArgumentList "q: /q"`
    if (name === "start" || name === "start-process" || name === "saps") {
      const own = /^-(?:verb|windowstyle|workingdirectory|credential|redirectstandard\w+)$/i
      const values = args.filter((arg, i) => !flag(arg) && !own.test(args[i - 1] ?? ""))
      return { words: values.flatMap((arg, i) => (i === 0 ? [arg] : arg.split(/,|\s+/).filter(Boolean))) }
    }
    return undefined
  }

  /** What a shell with no script of its own runs: a heredoc, or the text echoed into it. */
  function piped(command: Command, previous: Prior | undefined, shell: Kind): Inner | undefined {
    if (command.stdin !== undefined) return { text: command.stdin, shell }
    if (!command.piped || !previous) return undefined
    if (previous.stdin !== undefined) return { text: previous.stdin, shell }
    if (!/^(?:echo|printf|write-output|write-host)$/.test(named(previous.words[0] ?? ""))) return undefined
    return { text: previous.words.slice(1).join(" "), shell }
  }

  const FORK_BOMB = /(?<![\w:.])([\w:.]+)\s*\(\)\s*\{\s*\1\s*\|\s*\1\s*&\s*\}\s*;?\s*\1/
  const CD = new Set(["cd", "chdir", "pushd", "sl", "set-location", "push-location"])

  /** The command itself: keywords and `NAME=value` in front of it left out. */
  function plain(words: string[], shell: Kind) {
    const start = words.findIndex((word) => !KEYWORD.test(word) && !ASSIGN.test(word))
    if (start < 0) return []
    const rest = words.slice(start)
    // cmd needs no space before a switch: `rd/s/q`.
    const tight = shell === "cmd" ? /^([a-z@]+)(\/.+)$/i.exec(rest[0]) : undefined
    return tight ? [tight[1], tight[2], ...rest.slice(1)] : rest
  }

  function scan(commands: Command[], ctx: Context, depth: number, found: Set<Sign>): string | undefined {
    const folders = [ctx.cwd]
    let previous: Prior | undefined
    for (const command of commands) {
      while (folders.length <= command.level) folders.push(folders[folders.length - 1])
      folders.length = command.level + 1
      const here = { ...ctx, cwd: folders[command.level] }
      const words = plain(command.words, ctx.shell)
      const reason = judge(words, command, previous, here, depth, found)
      if (reason) return reason
      const name = named(words[0] ?? "")
      if (CD.has(name)) {
        const to = words.slice(1).find((arg) => arg === "-" || (!flag(arg) && !/^\/d$/i.test(arg)))
        // An unknown folder makes later relative paths unknown too.
        const place = to === "-" ? undefined : locate(to ?? (ctx.shell === "bash" ? "~" : "."), here)
        folders[command.level] = place?.file ?? ""
      }
      if (name === "popd" || name === "pop-location") folders[command.level] = ""
      previous = { words, stdin: command.stdin }
    }
    return undefined
  }

  function judge(
    given: string[],
    command: Command,
    previous: Prior | undefined,
    ctx: Context,
    depth: number,
    found: Set<Sign>,
  ): string | undefined {
    const words = plain(given, ctx.shell)
    const reason = block(words, command, previous, ctx)
    if (reason) return reason
    for (const risk of risks(words, command, previous)) found.add(risk)
    if (depth >= DEPTH) return undefined
    const inner = unwrap(words, command, previous, ctx.shell)
    if (!inner) return undefined
    if ("words" in inner) {
      if (inner.words.length === 0) return undefined
      return judge(inner.words, { ...command, writes: [] }, previous, ctx, depth + 1, found)
    }
    return check(inner.text, { ...ctx, shell: inner.shell }, depth + 1, found)
  }

  function check(text: string, ctx: Context, depth: number, found: Set<Sign>) {
    if (ctx.shell === "bash" && FORK_BOMB.test(text))
      return "it starts copies of itself until the computer stops responding"
    return scan(read(text, ctx.shell), ctx, depth, found)
  }

  export function inspect(command: string, ctx: Context): Verdict {
    const found = new Set<Sign>()
    const reason = check(command, ctx, 0, found)
    if (found.has("dynamic") && found.has("download")) found.add("remoteScript")
    return { ...(reason ? { block: reason } : {}), risks: RISKS.filter((risk) => found.has(risk)) }
  }

  /** Permissions whose request carries a command that will run if it is granted. */
  const RUNS = new Set(["bash", "external_directory", "sandbox_escalation"])

  /** The verdict on a permission request: every command it carries, judged together. */
  export function request(
    input: { permission: string; metadata?: Readonly<Record<string, unknown>> },
    ctx: Omit<Context, "shell">,
  ): Verdict {
    if (!RUNS.has(input.permission)) return { risks: [] }
    const meta = input.metadata ?? {}
    const list = [meta.command, ...(Array.isArray(meta.commands) ? meta.commands : [])]
    const place = {
      ...ctx,
      cwd: typeof meta.cwd === "string" ? meta.cwd : ctx.cwd,
      shell: kind(meta.shell),
    }
    const verdicts = list.filter((item) => typeof item === "string").map((item) => inspect(item, place))
    const reason = verdicts.find((item) => item.block)?.block
    return {
      ...(reason ? { block: reason } : {}),
      risks: RISKS.filter((risk) => verdicts.some((item) => item.risks.includes(risk))),
    }
  }
}
