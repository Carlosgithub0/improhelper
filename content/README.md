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

## Scales: `scales.json`

Each scale has an `id`, a `name`, `aliases`, a `family`, a `mode` number (or `null`) and its `degrees`, e.g. `"1 2 b3 4 5 6 b7"`.
