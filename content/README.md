# Content

Add or edit files here and push to `main`; the app redeploys and the tablet picks up the change. If a file is malformed, the build fails with the file name, the line number and what's wrong, and the version already on the tablet stays as it is.

## Progressions: `progressions/<id>.chart`

```
title: Minor blues
group: Blues            # library section; new names create new sections
key: Cm                 # C, Eb, F#m, "C minor"…
time: 4/4               # optional, default 4/4
groups: 2+2+3           # optional beat grouping for odd meters
tempo: 130              # optional, default 120
styles: swing, slow-blues
tags: blues, jazz
description: Optional one-liner.

[A] | Cm7 | Fm7 | Cm7 | % |
    | Ab7 | G7alt | Cm7 Ab7 | Dm7b5{locrian} G7alt |
```

| Write | Meaning |
|---|---|
| `\| Dm7 G7 \|` | Chords split the bar evenly (2 + 2 beats in 4/4) |
| `\| C . . G7 \|` | `.` holds the previous chord one slot (3 + 1 beats) |
| `\| . Am . . \|` | Leading `.` continues the last chord of the previous bar |
| `%` | Repeat the previous bar |
| `N.C.` | No chord |
| `Cm7{dorian}` | Force the scale shown for this chord (id, name or alias from `scales.json`) |
| `[A]`, `[Bridge]` | Section label at the start of a line |
| `# note` | Comment (needs a space after `#`) |

In odd meters the number of slots must divide the beat count: in 7/8, write `| Ebm7 . . . . Bbm7 . |` for 5 + 2.

Styles: `swing`, `swing-up`, `ballad`, `jazz-waltz`, `latin-jazz`, `blues-shuffle`, `slow-blues`, `funk`, `funk-halftime`, `samba`, `bossa`, `baiao`, `xote`, `arrasta-pe`, `fusion`, `odd-meter`.

## Licks: `licks/<id>.abc`

A header, a line with `---`, then the music in [ABC notation](https://abcnotation.com/wiki/abc:standard:v2.1) (no `X:` or `T:` needed).

```
title: Enclosure into the 3rd
context: Major ii–V–I     # library section
key: C                    # the key it's written in; the app transposes from here
tempo: 160                # optional, default 120
feel: swing               # swing (default) or straight
tags: bebop, enclosure
description: Optional sentence on what to listen for.
---
M:4/4
L:1/8
K:C
"Dm7" DEFA cBAF | "G7" GBdf _agf^d | "Cmaj7" e2 gb- b4 |]
```

Quick ABC: `C D E` are the octave from middle C, `c d e` the one above, `C,` an octave lower, `c'` higher. `^` sharp, `_` flat, `=` natural (they last to the end of the bar). With `L:1/8`, a plain note is an eighth, `C2` a quarter, `C/` a sixteenth, `(3CDE` a triplet, `z` a rest, `C-C` a tie. Chord symbols go in quotes before a note.

The tests check every lick: no ABC warnings, every bar the right length, and each chord symbol on a note (not on a rest or a tied note), since that's where the backing chord starts.

## Scales: `scales.json`

Each scale has an `id`, a `name`, `aliases`, a `family`, a `mode` number (or `null`) and its `degrees`, e.g. `"1 2 b3 4 5 6 b7"`.
