// One bot of a clinic as the Control Central API reports it. `pattern` is the
// regular expression the clinic sheet's carrier column has to match for the
// bot to take the row, and `status` is the line the API shows: Active, 2FA,
// Bad Credentials and so on.
export type CarrierBot = {
  name: string;
  pattern: string;
  status: string;
};

export type CarrierMatcher = {
  name: string;
  matches: (carrierCell: string) => boolean;
};

// A bot with any other status cannot run, so its rows stay out of the report.
// The old tool listed the same four.
const USABLE_BOT_STATUSES = ["Active", "Bad Credentials", "2FA", "Security Question"];

// Real clinic patterns run past five hundred characters, because one
// expression covers every carrier name and state a bot answers to. This bound
// only refuses a body that could not be a pattern at all.
const MAX_PATTERN_LENGTH = 2_000;

type JsPattern = { source: string; flags: string };

/**
 * Whether the pattern repeats a group that itself repeats or alternates. That
 * shape backtracks without end on the wrong text, and JavaScript cannot
 * interrupt a regular expression once it starts, so the whole action would stop
 * answering. Allow literal alternatives only when splits are unambiguous.
 */
function hasNestedQuantifier(pattern: string): boolean {
  const groups: Array<{ start: number; repeats: boolean; alternates: boolean }> = [];

  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (char === "(") {
      groups.push({ start: index + 1, repeats: false, alternates: false });
      continue;
    }
    if (char === ")") {
      const group = groups.pop();
      if (group === undefined) continue;
      const next = pattern[index + 1];
      if ((next === "*" || next === "+" || next === "{") && (group.repeats || group.alternates)) {
        const body = pattern.slice(group.start, index);
        if (!hasDistinctSplits(body)) return true;
      }
      const parent = groups.at(-1);
      if (parent !== undefined && (group.repeats || group.alternates)) parent.repeats = true;
      continue;
    }
    const current = groups.at(-1);
    if (current === undefined) continue;
    if (char === "*" || char === "+" || char === "{") current.repeats = true;
    if (char === "|") current.alternates = true;
  }

  return false;
}

// A shorter alternative may prefix a longer one only if the remainder
// cannot start another iteration. For example (AB|ABCD)+, but never (A|AA)+.
function hasDistinctSplits(body: string): boolean {
  if (!/^[a-z ]+(?:\|[a-z ]+)+$/i.test(body)) return false;
  const words = body.toLowerCase().split("|");
  if (new Set(words).size !== words.length) return false;
  const starts = new Set(words.map((word) => word[0]));
  return words.every((word) =>
    words.every((other) => !other.startsWith(word) || !starts.has(other[word.length]))
  );
}

const word = String.raw`[\p{L}\p{N}_]`;
const boundary = `(?:(?<=${word})(?!${word})|(?<!${word})(?=${word}))`;

// Python 3.6 treats inline flags as global even in the middle of a pattern.
// Scan escaped pairs together so literal backslashes survive translation.
function toJsPattern(pattern: string): JsPattern | null {
  if (!pattern.trim() || pattern.length > MAX_PATTERN_LENGTH) return null;
  let inClass = false;
  // Some legacy patterns quantify lookaheads, which JS forbids in Unicode mode.
  let flags = /\\[wWbd]/.test(pattern) ? "uy" : "y";
  let body = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") {
      const escape = pattern[++i];
      if (escape === undefined) return null;
      if (escape === "w") body += inClass ? word.slice(1, -1) : word;
      else if (escape === "W" && !inClass) body += String.raw`[^\p{L}\p{N}_]`;
      else if (escape === "b" && !inClass) body += boundary;
      else if (escape === "d") body += String.raw`\p{Nd}`;
      else if (escape === "-" && !inClass) body += "-";
      else body += "\\" + escape;
      continue;
    }
    if (!inClass && c === "(" && pattern[i + 1] === "?") {
      const modifier = /^\(\?([im]+)\)/.exec(pattern.slice(i));
      if (modifier) {
        for (const flag of modifier[1]) if (!flags.includes(flag)) flags += flag;
        i += modifier[0].length - 1;
        continue;
      }
    }
    // Python accepts an unmatched closing bracket or incomplete brace literally.
    if (!inClass && (c === "]" || (c === "{" && !/^\{\d+(?:,\d*)?\}/.test(pattern.slice(i)))))
      body += "\\";
    if (c === "[") inClass = true;
    if (c === "]") inClass = false;
    body += c;
  }
  if (hasNestedQuantifier(pattern)) return null;
  return { source: body, flags };
}

export function carrierMatcher(bot: CarrierBot): CarrierMatcher | null {
  const pattern = toJsPattern(bot.pattern);
  if (pattern === null) return null;

  let regex: RegExp;
  try {
    regex = new RegExp(pattern.source, pattern.flags);
  } catch {
    return null;
  }

  return {
    name: bot.name,
    matches: (carrierCell) => {
      // Sticky matching starts at zero even with multiline anchors.
      regex.lastIndex = 0;
      return regex.test(carrierCell.trim());
    },
  };
}

export function isUsableCarrierBot(bot: CarrierBot): boolean {
  return USABLE_BOT_STATUSES.includes(bot.status);
}

// The bots that can take rows, in the order the API listed them. A bot whose
// pattern this app will not run comes back separately, so the run can tell the
// operator that its rows are missing instead of leaving a shorter list behind.
export function carrierMatchers(bots: CarrierBot[]): {
  matchers: CarrierMatcher[];
  unsupported: CarrierBot[];
} {
  const matchers: CarrierMatcher[] = [];
  const unsupported: CarrierBot[] = [];
  for (const bot of bots) {
    if (!isUsableCarrierBot(bot)) continue;
    const matcher = carrierMatcher(bot);
    if (matcher === null) {
      console.log(`Carrier pattern of ${bot.name} is not one this app can run.`);
      unsupported.push(bot);
      continue;
    }
    matchers.push(matcher);
  }
  return { matchers, unsupported };
}

// Matchers for bots the clinic has but cannot run (disabled and the like).
// The unmatched-rows card uses these so a row that only those bots would take
// is not listed as an unknown carrier; the inactive-carriers card already
// explains why those rows are missing.
export function disabledCarrierMatchers(bots: CarrierBot[]): CarrierMatcher[] {
  const matchers: CarrierMatcher[] = [];
  for (const bot of bots) {
    if (isUsableCarrierBot(bot)) continue;
    const matcher = carrierMatcher(bot);
    if (matcher === null) continue;
    matchers.push(matcher);
  }
  return matchers;
}

/**
 * Whether a carrier cell matches any of the given bots. An empty cell never
 * matches, which is the same rule the report uses when it assigns rows.
 */
export function carrierMatchesAny(carrierCell: string, matchers: CarrierMatcher[]): boolean {
  const trimmed = carrierCell.trim();
  if (trimmed === "") return false;
  return matchers.some((matcher) => matcher.matches(trimmed));
}

// Every bot the clinic cannot run right now, which is what tells an operator
// why rows are missing from the results.
export function inactiveCarrierBots(bots: CarrierBot[]): Array<{ name: string; status: string }> {
  return bots
    .filter((bot) => bot.status !== "Active")
    .map((bot) => ({ name: bot.name, status: bot.status }));
}

function carrierStatusOf(status: unknown): string {
  if (typeof status !== "object" || status === null) return "";
  const description = (status as { description?: unknown }).description;
  return typeof description === "string" ? description : "";
}

function carrierBotOf(entry: unknown): CarrierBot | null {
  if (typeof entry !== "object" || entry === null) return null;

  const record = entry as {
    bot?: unknown;
    regex?: unknown;
    isSharedRegExp?: unknown;
    status?: unknown;
  };
  if (typeof record.bot !== "object" || record.bot === null) return null;

  const definition = record.bot as { botName?: unknown; regex?: unknown };
  if (typeof definition.botName !== "string") return null;
  const name = definition.botName.trim();
  if (name === "") return null;

  // A shared bot carries one pattern for every clinic; the rest carry a
  // pattern written for this clinic alone.
  const pattern = record.isSharedRegExp === true ? definition.regex : record.regex;
  if (typeof pattern !== "string") return null;

  return { name, pattern, status: carrierStatusOf(record.status) };
}

/**
 * Reads the bot list of one clinic document. Returns null when the body is not
 * the shape the API documents, so the caller reports an unavailable API
 * instead of an empty clinic.
 */
export function parseCarrierBots(payload: unknown): CarrierBot[] | null {
  if (typeof payload !== "object" || payload === null) return null;
  const entries = (payload as { clinicBot?: unknown }).clinicBot;
  if (!Array.isArray(entries)) return null;

  const bots: CarrierBot[] = [];
  for (const entry of entries) {
    const bot = carrierBotOf(entry);
    if (bot !== null) bots.push(bot);
  }
  return bots;
}
