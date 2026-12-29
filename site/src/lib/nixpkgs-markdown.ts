/**
 * Input preprocessing to convert the markdown flavour of the nixpkgs manual to plain CommonMark.
 *
 */

import { defineMdastPlugin } from "satteri";

/** Where an `(#id)` reference points, and the text for a link without one. */
export interface AnchorTarget {
  href: string;
  text: string;
}

export interface ConvertOptions {
  /** Resolves the id of a `(#id)` reference. */
  anchor?: (id: string) => AnchorTarget | undefined;
  /** Called with a description of content this converter has to drop. */
  onDrop?: (what: string) => void;
}

type Fence = { count: number; char: string; info: string };

function fenceAt(line: string, allowInfo: boolean): Fence | null {
  const char = line[0];
  if (char !== "`" && char !== "~") return null;
  let count = 1;
  while (line[count] === char) count++;
  if (count < 3) return null;
  const info = line.slice(count).trim();
  if (info !== "" && !allowInfo) return null;
  return { count, char, info };
}

/**
 * Marks the lines that belong to a fenced code block, delimiters included,
 * and reports the fence still open at the end of the input. Mirrors the fence
 * tracking in nixos-render-docs so that headings, `:::` markers and `:` lines
 * inside code samples are left alone.
 */
function scanFences(lines: string[]): {
  fenced: boolean[];
  open: Fence | null;
} {
  const fenced = new Array<boolean>(lines.length).fill(false);
  let open: Fence | null = null;
  lines.forEach((raw, i) => {
    const line = raw.replace(/^ {0,3}/, "");
    if (line.startsWith("```") || line.startsWith("~~~")) {
      if (open === null) {
        open = fenceAt(line, true);
      } else {
        const end = fenceAt(line, false);
        if (end && end.char === open.char && end.count >= open.count) {
          open = null;
        }
      }
      fenced[i] = true;
      return;
    }
    fenced[i] = open !== null;
  });
  return { fenced, open };
}

/** The fence left open at the end of the text, if any. */
export function unterminatedFence(text: string): string | undefined {
  const { open } = scanFences(text.split("\n"));
  return open ? open.char.repeat(open.count) : undefined;
}

const HEADING = /^ {0,3}(#+)\s+(.*?)\s*(?:\{#([\w.-]+)\})?\s*$/;

/** Headings of a document, with the explicit anchor nixpkgs docs carry. */
export function headings(
  text: string,
): { depth: number; title: string; id?: string }[] {
  const lines = text.split("\n");
  const { fenced } = scanFences(lines);
  const found: { depth: number; title: string; id?: string }[] = [];
  lines.forEach((line, i) => {
    if (fenced[i]) return;
    const heading = HEADING.exec(line);
    if (!heading) return;
    const id = heading[3];
    found.push({
      depth: heading[1]!.length,
      title: heading[2]!,
      ...(id ? { id } : {}),
    });
  });
  return found;
}

/**
 * The `{.example #id}` and `{.figure #id}` containers of a document.
 */
export function containers(text: string): { id: string; title: string }[] {
  const lines = text.split("\n");
  const { fenced } = scanFences(lines);

  const found: { id: string; title: string }[] = [];
  lines.forEach((line, i) => {
    if (fenced[i]) return;
    const opened = CONTAINER_OPEN.exec(line);
    if (!opened) return;
    const id = /(?:^|\s)#([\w.-]+)/.exec(opened[3]!);
    if (!id) return;
    const heading = lines
      .slice(i + 1, i + 4)
      .map((next) => HEADING.exec(next))
      .find(Boolean);
    found.push({ id: id[1]!, title: heading ? heading[2]! : id[1]! });
  });
  return found;
}

/** A line that starts a block and therefore ends the lead paragraph. */
const BLOCK_START = /^\s*(#|>|:{3,}|[-*+] |\d+\. |:( |$)|```|~~~|\|)/;

/** Plain-text lead paragraph, for listings and meta descriptions. */
export function leadText(markdown: string): string {
  const lead: string[] = [];
  for (const line of markdown.split("\n")) {
    const text = line.trim();
    if (text === "") {
      if (lead.length > 0) break;
      continue;
    }
    // a document may open with a comment or a bare inline anchor
    if (text.startsWith("<!--") || /^\[\]\{[^}]*\}$/.test(text)) continue;
    if (BLOCK_START.test(line)) break;
    lead.push(text);
  }
  const plain = lead
    .join(" ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 200 ? `${plain.slice(0, 199).trimEnd()}…` : plain;
}

/** `[label]{#id .class}`, the manual's bracketed spans. */
const BRACKETED_SPAN = /\[([^\]]*)\]\{([^}]*)\}/g;

/** `[](#id)`, a link that takes its text from the target. */
const EMPTY_LINK = /\[\]\((#[\w.-]+)\)/g;

/** `[label](#id)`, a link to an anchor somewhere in the manual. */
const ANCHOR_LINK = /\[([^\]]+)\]\((#[\w.-]+)\)/g;

/** Ids of the bracketed spans a document uses as inline anchors. */
export function inlineAnchorIds(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(BRACKETED_SPAN)) {
    const id = /(?:^|\s)#([\w.-]+)/.exec(match[2]!);
    if (id) found.push(id[1]!);
  }
  return found;
}

/** The `[start, end)` ranges of the inline code spans of a line. */
function codeSpans(line: string): [number, number][] {
  const spans: [number, number][] = [];
  const ticks = /`+/g;
  for (let open = ticks.exec(line); open; open = ticks.exec(line)) {
    const end = line.indexOf(open[0], open.index + open[0].length);
    if (end < 0) break;
    spans.push([open.index, end + open[0].length]);
    ticks.lastIndex = end + open[0].length;
  }
  return spans;
}

/**
 * Like `String.replace`, but leaves matches that start inside inline code.
 * A match may contain code: `` [`stdenv`](#sec-using-stdenv) `` is a link.
 */
export function replaceOutsideCode(
  line: string,
  pattern: RegExp,
  replace: (match: string, ...groups: string[]) => string,
): string {
  const spans = codeSpans(line);
  return line.replace(pattern, (match: string, ...rest) => {
    const offset = rest[rest.length - 2] as number;
    if (spans.some(([start, end]) => offset >= start && offset < end)) {
      return match;
    }
    return replace(match, ...(rest.slice(0, -2) as string[]));
  });
}

export function spansToHtml(line: string): string {
  return replaceOutsideCode(line, BRACKETED_SPAN, (span, label, attrs) => {
    const id = /(?:^|\s)#([\w.-]+)/.exec(attrs!);
    if (!id) return span;
    return `<span id="${id[1]}">${label}</span>`;
  });
}

/**
 * Rewrites anchor references to the page that holds the anchor, and
 * bracketed spans to elements that carry their id.
 * `[](#sec-foo)` -> `[Foo](/nixpkgs/<page>#sec-foo)`.
 */
function convertReferences(line: string, options: ConvertOptions): string {
  const spans = spansToHtml(line);
  const empty = replaceOutsideCode(spans, EMPTY_LINK, (_link, anchor) => {
    const target = options.anchor?.(anchor!.slice(1));
    if (!target) {
      options.onDrop?.(`link to unknown anchor ${anchor}`);
      return `\`${anchor}\``;
    }
    return `[${target.text}](${target.href})`;
  });
  return replaceOutsideCode(empty, ANCHOR_LINK, (_link, label, anchor) => {
    const target = options.anchor?.(anchor!.slice(1));
    if (!target) {
      options.onDrop?.(`link to unknown anchor ${anchor}`);
      return label!;
    }
    return `[${label}](${target.href})`;
  });
}

/** `[label]: #id`, the definition of a reference-style link. */
const ANCHOR_DEFINITION = /^( {0,3}\[[^\]]+\]:\s*)#([\w.-]+)(.*)$/;

function convertLinks(
  lines: string[],
  fenced: boolean[],
  options: ConvertOptions,
): void {
  lines.forEach((line, i) => {
    if (fenced[i]) return;
    const definition = ANCHOR_DEFINITION.exec(line);
    if (definition) {
      const [, label, id, rest] = definition;
      const target = options.anchor?.(id!);
      if (target) lines[i] = `${label}${target.href}${rest}`;
      else options.onDrop?.(`link to unknown anchor #${id}`);
      return;
    }
    lines[i] = convertReferences(line, options);
  });
}

const CONTAINER_OPEN = /^([ \t]*)(:{3,})\s*\{([^}]*)\}\s*$/;

/**
 * Rewrites anonymous `:::{.class}` containers into named directives:
 * `::: {.note}` -> `:::note`, `::: {.example #id}` -> `:::example{#id}`.
 */
function nameContainers(lines: string[], fenced: boolean[]): void {
  lines.forEach((line, i) => {
    if (fenced[i]) return;
    const opened = CONTAINER_OPEN.exec(line);
    if (!opened) return;
    const tokens = opened[3]!.split(/\s+/).filter(Boolean);
    const cls = tokens.find((token) => token.startsWith("."));
    if (!cls) return;
    const rest = tokens.filter((token) => token !== cls);
    const attributes = rest.length ? `{${rest.join(" ")}}` : "";
    lines[i] = `${opened[1]}${opened[2]}${cls.slice(1)}${attributes}`;
  });
}

/**
 * Renders the containers that `nameContainers` writes as `<div>` elements.
 * Sätteri drops a directive that no plugin renders, with all its content.
 * `:::example{#id}` -> `<div class="example" id="id">`.
 */
export const containerDirectives = defineMdastPlugin({
  name: "container-directives",
  containerDirective(node, ctx) {
    const { id, class: cls } = node.attributes ?? {};
    // Astro uses Sätteri 0.10, which has `setProperty` but no `setField`.
    ctx.setProperty(node, "data", {
      hName: "div",
      hProperties: {
        className: [node.name, ...(cls ? cls.split(/\s+/) : [])],
        ...(id ? { id } : {}),
      },
    });
  },
});

/** Rewrites nixpkgs-flavoured markdown (mix of MyST & Custom syntax) into CommonMark
 *
 * TODO: Reduce the preprocsssing; (1) write mdast plugins; (2) migrate content; (3) remainder.
 * The remainder shall get smaller over time.
 */
export function toCommonmark(
  markdown: string,
  options: ConvertOptions = {},
): string {
  const lines = markdown.split("\n");
  const { fenced } = scanFences(lines);
  nameContainers(lines, fenced);
  convertLinks(lines, fenced, options);
  return lines.join("\n");
}
