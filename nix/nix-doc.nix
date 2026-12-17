# The Markdown sources of the Nix manual, for rendering on the site
#
# PROTOTYPE: the Nix manual build already renders the book to Markdown
# (`[output.markdown]` in book.toml) but installs only the HTML. This
# override keeps the Markdown, with all includes and generated pages expanded.
{
  lib,
  runCommand,
  nixVersions,
}:
let
  # The same Nix release as `pkgs.nix`
  nix-manual = nixVersions.nixComponents_2_35.nix-manual.overrideAttrs (old: {
    # Keep `[label]{#id}` anchors in the Markdown output; upstream strips them
    # for every renderer except HTML.
    postPatch = (old.postPatch or "") + ''
      substituteInPlace anchors.jq \
        --replace-fail 'else transform_anchors_strip end' 'else . end'
    '';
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
