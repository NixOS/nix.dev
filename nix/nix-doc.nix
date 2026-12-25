# The Nix manual build renders the book to Markdown (`[output.markdown]` in
# book.toml), but installs only the HTML. This override keeps the Markdown and
# the table of contents.
{
  lib,
  runCommand,
  nixVersions,
}:
let
  nix-manual = nixVersions.nixComponents_2_35.nix-manual.overrideAttrs (old: {
    postInstall = old.postInstall + ''
      cp -r markdown $out/share/doc/nix/markdown
      # The table of contents, with its includes expanded by the build
      cp source/SUMMARY.md $out/share/doc/nix/markdown/
    '';
  });
in
runCommand "nix-doc" { } ''
  cp -rL --no-preserve=mode ${nix-manual}/share/doc/nix/markdown $out
  echo ${lib.escapeShellArg nix-manual.version} >$out/.version
''
