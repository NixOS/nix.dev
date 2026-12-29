# Generated with tex2nix 0.0.0
{
  texliveSmall,
  extraTexPackages ? [ ],
}:
texliveSmall.withPackages (
  ps: with ps; [
    amsmath
    atbegshi
    atveryend
    bitset
    capt-of
    cmap
    colortbl
    etexcmds
    etoolbox
    fancyvrb
    float
    fncychap
    fontspec
    framed
    geometry
    gettitlestring
    hopatch
    hycolor
    hypcap
    hyperref
    iftex
    infwarerr
    intcalc
    kvdefinekeys
    kvoptions
    kvsetkeys
    letltxmacro
    ltxcmds
    minitoc
    needspace
    ntheorem
    parskip
    pdfescape
    pdftexcmds
    polyglossia
    refcount
    rerunfilecheck
    stringenc
    tabulary
    titlesec
    uniquecounter
    upquote
    url
    varwidth
    wrapfig
    xcolor
  ] ++ extraTexPackages ps
)

