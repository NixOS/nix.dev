/** Navigation data that the sidebar and the mobile menu share. */

import { leaves, MANUALS, type Manual, type TreeNode } from "./nixpkgs-doc";

/** The path of a page without a trailing slash, the form the nav tree uses. */
export const currentPath = (url: URL): string =>
  url.pathname.replace(/\/+$/, "");

const inside = (current: string, path: string) =>
  current === path || current.startsWith(`${path}/`);

export interface Topic {
  label: string;
  href: string;
  active: boolean;
  external?: boolean;
}

/** The manuals to switch between, with the one that holds `current` active. */
export const topics = (current: string): Topic[] => [
  {
    label: "NixOS",
    href: "/nixos/preface",
    active: inside(current, "/nixos"),
  },
  {
    label: "Nixpkgs",
    href: "/nixpkgs/preface",
    active: inside(current, "/nixpkgs"),
  },
  {
    label: "Nix",
    href: "/nix/introduction",
    active: inside(current, "/nix"),
  },
];

/** The manual that holds the page at `current`. */
export const manualOf = (current: string): Manual | undefined =>
  (Object.keys(MANUALS) as Manual[]).find((manual) =>
    inside(current, `/${manual}`),
  );

/** Checks whether a link is on the path the reader is currently viewing. */
export const related = (href: string, current: string): boolean =>
  href === current ||
  current.startsWith(`${href}/`) ||
  href.startsWith(`${current}/`);

/** Checks whether a page below `nodes` is on the path of `current`. */
export const contains = (nodes: TreeNode[], current: string): boolean =>
  leaves(nodes).some((leaf) => related(leaf.href, current));
