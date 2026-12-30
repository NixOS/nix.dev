{
  inputs ? import ./nix/inputs.nix,
  system ? builtins.currentSystem,
  pkgs ? import inputs.main.nixpkgs-rolling {
    config = { };
    overlays = [ ];
    inherit system;
  },
  withManuals ? false, # building the manuals is expensive
  withPDF ? false, # building the PDF is expensive
  nixMasterManualPath ? null, # store path of the Nix manual built by Hydra from master
  inNixShell ? false # Provided by direnv-nix; Ignored for now.
}:
let
  lib = pkgs.lib;
  releases = import ./nix/releases.nix { inherit lib inputs system; };
  nix-dev-python-pkgs = with pkgs.python3.pkgs; [
    linkify-it-py
    myst-parser
    sphinx
    sphinx-book-theme
    sphinx-copybutton
    sphinx-design
    sphinx-notfound-page
    sphinx-sitemap
    pkgs.perl
  ];
  # generated with nix run github:rgri/tex2nix -- *.tex *.sty
  nix-dev-latex = [
    (pkgs.callPackage ./nix/tex-env.nix {
      extraTexPackages = {
        inherit (pkgs.texlive) latexmk gnu-freefont;
      };
    })
  ];
  nix-dev = pkgs.stdenv.mkDerivation {
    name = "nix-dev";
    src = ./.;
    nativeBuildInputs = nix-dev-python-pkgs ++ nix-dev-latex ++ [ pkgs.pagefind ];
    buildPhase =
      let
        substitutedNixManualReference = pkgs.substitute {
          src = ./source/reference/nix-manual.md;
          substitutions = lib.concatLists (
            lib.mapAttrsToList (from: to: [
              "--subst-var-by"
              from
              to
            ]) releases.substitutions
          );
        };
      in
      ''
        cp -f ${substitutedNixManualReference} source/reference/nix-manual.md
        make html
        ${lib.optionalString withPDF "make latexpdf"}
      '';
    installPhase =
      let
        # Various versions of the Nix manuals, grep for (nix-manual)= to find where they are displayed.
        # FIXME: This requires human interaction to update! See ./CONTRIBUTING.md for details.
        release = version: nix: ''
          cp -R --no-preserve=mode ${nix.doc}/share/doc/nix/manual $out/manual/nix/${version}

          # add upstream page redirects of the form `<from> <to> <status>`, excluding comments and empty lines
          # not all releases have that though
          if [[ -f ${nix.doc}/share/doc/nix/manual/_redirects ]]; then
            sed '/^#/d;/^$/d;s#^\(.*\) \(.*\) #/manual/nix/${version}\1 /manual/nix/${version}\2 #g' ${nix.doc}/share/doc/nix/manual/_redirects >> $out/_redirects
          fi

          # provide a single-page view from mdBook's print feature.
          # this is hacky but cheap and does work.
          sed -z 's|\s*window\.addEventListener(\x27load\x27, function() {\s*window\.setTimeout(window.print, 100);\s*});||g' ${nix.doc}/share/doc/nix/manual/print.html > $out/manual/nix/${version}/nix-${version}.html
        '';
        # Redirects from mutable URLs like /manual/nix/latest/... to /manual/nix/2.21/...
        mutableRedirect = mutable: immutable: ''
          echo "/manual/nix/${mutable}/* /manual/nix/${immutable}/:splat 302" >> $out/_redirects
        '';
      in
      ''
        mkdir -p $out/manual/nix
        cp -R build/html/* $out/
        ${lib.optionalString withPDF "cp build/latex/nix-dev.pdf $out/"}
      ''
      + lib.optionalString withManuals ''
        ${lib.concatStringsSep "\n" (lib.mapAttrsToList release releases.nixReleases)}
        ${lib.concatStringsSep "\n" (lib.mapAttrsToList mutableRedirect releases.mutableNixManualRedirects)}
      ''
      + lib.optionalString (nixMasterManualPath != null) ''
        ${release "development" { doc = builtins.storePath nixMasterManualPath; }}
        ${mutableRedirect "unstable" "development"}
      '';
  };

  devmode =
    let
      boolean = x: if x then "true" else "false";
    in

    pkgs.devmode.override {
      buildArgs = "-A build --show-trace --arg withManuals ${boolean withManuals} --arg withPDF ${boolean withPDF}";
      open = "/index.html";
    };
  update-nix-releases = pkgs.callPackage ./nix/update-nix-releases.nix { };
  update-nixpkgs-releases = pkgs.callPackage ./nix/update-nixpkgs-releases.nix { };

  nixpkgs-master = inputs.main.nixpkgs-master;
  pkgs-master = (import nixpkgs-master {
    inherit system;
  });

  nixpkgs-doc = pkgs.callPackage ./nix/nixpkgs-doc.nix {
    nixpkgs = nixpkgs-master;
    revision = nixpkgs-master.revision;
    inherit (pkgs-master.nixpkgs-manual) lib-docs;
  };

  nixos-doc = pkgs.callPackage ./nix/nixos-doc.nix {
    nixpkgs = nixpkgs-master;
    revision = nixpkgs-master.revision;
  };

  nix-doc = pkgs.callPackage ./nix/nix-doc.nix { };
in
{
  # build with `nix-build -A build`
  build = nix-dev;

  # the content folders of the site
  inherit nixpkgs-doc nixos-doc nix-doc pkgs-master;

  # tools for CI jobs, so they don't have to build the whole development shell
  # run with e.g. `nix run -f . vale`
  inherit update-nix-releases update-nixpkgs-releases;
  inherit (pkgs) editorconfig-checker netlify-cli vale;

  shell = pkgs.mkShell {
    inputsFrom = [ nix-dev ];
    packages = [
      devmode
      update-nix-releases
      update-nixpkgs-releases
      pkgs.npins
      pkgs.python3.pkgs.black
      pkgs.vale
      pkgs.netlify-cli
      pkgs.nodejs_26
    ];

    shellHook = ''
      # link to the nixpkgs, nixos and nix source derivations
      rm -rf ${toString ./site}/nixpkgs-doc ${toString ./site}/nixos-doc ${toString ./site}/nix-doc
      ln -s ${nixpkgs-doc} ${toString ./site}/nixpkgs-doc
      ln -s ${nixos-doc} ${toString ./site}/nixos-doc
      ln -s ${nix-doc} ${toString ./site}/nix-doc

      # Vibegarden opens older versions of the site from clean checkouts,
      # which do not have the links above
      export NIXPKGS_DOC_DIR=${nixpkgs-doc}
      export NIXOS_DOC_DIR=${nixos-doc}
      export NIX_DOC_DIR=${nix-doc}
    '';
  };
}
