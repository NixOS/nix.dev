import { readFile } from "node:fs/promises";
import path from "node:path";

import type { Nav, NavNode } from "./nixpkgs-doc";
import { replaceOutsideCode, spansToHtml } from "./nixpkgs-markdown";

const SUMMARY_ENTRY = /^( *)- \[(.*)\]\((.+\.md)\)$/;

interface Entry {
  label: string;
  file: string;
  children: Entry[];
}

export async function readSummary(root: string): Promise<Nav> {
  const file = path.join(root, "SUMMARY.md");
  const top: Entry[] = [];
  const childrenByDepth: Entry[][] = [top];
  for (const line of (await readFile(file, "utf8")).split("\n")) {
    const match = SUMMARY_ENTRY.exec(line);
    if (!match) continue;
    const depth = match[1]!.length / 2;
    const siblings = childrenByDepth[depth];
    if (!siblings) throw new Error(`${file}: unexpected indent: ${line}`);
    const entry = {
      label: match[2]!.replace(/`/g, ""),
      file: match[3]!,
      children: [],
    };
    siblings.push(entry);
    childrenByDepth.length = depth + 1;
    childrenByDepth.push(entry.children);
  }
  const nav = (entries: Entry[]): NavNode[] =>
    entries.map(({ label, file, children }) => {
      const leaf = { file, label };
      if (children.length === 0) return leaf;
      const id = file.endsWith("/index.md")
        ? path.posix.basename(path.posix.dirname(file))
        : path.posix.basename(file, ".md");
      return { label, id, children: [leaf, ...nav(children)] };
    });
  return { items: nav(top), open: [] };
}

const FENCE = /^( *(?:(?:[-*+]|\d+[.)]) +)?)(`{3,}|~{3,})(.*)$/;

/**
 * Marks the lines of fenced code blocks, delimiters included.
 * A code block in a list item also ends with the item: at the first line
 * that is indented less than the opening fence.
 */
function fencedLines(lines: string[]): boolean[] {
  let open: { indent: number; marker: string } | undefined;
  return lines.map((line) => {
    const indent = line.length - line.trimStart().length;
    if (open && line.trim() !== "" && indent < open.indent) open = undefined;
    const fence = FENCE.exec(line);
    // A backtick fence has no backticks after it: ```x``` is inline code.
    if (fence && fence[2]![0] === "`" && fence[3]!.includes("`")) {
      return open !== undefined;
    }
    if (fence && !open) {
      open = { indent: fence[1]!.length, marker: fence[2]! };
      return true;
    }
    if (
      fence &&
      open &&
      fence[2]![0] === open.marker[0] &&
      fence[2]!.length >= open.marker.length &&
      fence[3]!.trim() === ""
    ) {
      open = undefined;
      return true;
    }
    return open !== undefined;
  });
}

const FILE_LINK =
  /(\]\(|\]:[ \t]*|href=")([^\s)"#:]+\.(?:md|html))(#[^\s)"]*)?/g;

export interface NixConvertOptions {
  pageHref: (file: string) => string | undefined;
  onDrop?: (what: string) => void;
}

export function nixToCommonmark(
  markdown: string,
  file: string,
  options: NixConvertOptions,
): string {
  const lines = markdown.split("\n");
  const fenced = fencedLines(lines);
  const dir = path.posix.dirname(file);
  return lines
    .map((line, i) => {
      if (fenced[i]) return line;
      return replaceOutsideCode(
        spansToHtml(line),
        FILE_LINK,
        (link, open, target, fragment) => {
          const resolved = path.posix
            .join(dir, target!)
            .replace(/\.html$/, ".md");
          const href = options.pageHref(resolved);
          if (!href) {
            options.onDrop?.(`link to unknown file ${resolved}`);
            return link;
          }
          return `${open}${href}${fragment ?? ""}`;
        },
      );
    })
    .join("\n");
}
