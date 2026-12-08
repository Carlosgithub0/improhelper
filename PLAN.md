# ImproHelper — Plan

A personal practice tool for piano improvisation: generated backing tracks with a compact live view of chords and scales, plus a thorough reference library. It runs on an Android tablet on the piano's music stand.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Platform | **PWA** (installable web app) | Easy to use (home-screen icon, full screen, offline) and easy to update (push to GitHub → tablet picks it up). No app store, and it can be built and tested on a PC. |
| Audio | **Generated** with Tone.js and sampled instruments | Each part gets its own volume slider, tempo and key change cleanly, and every progression becomes a backing track. |
| Stack | TypeScript, Vite, Tone.js, abcjs (notation), Vitest | Small and well supported. No backend. |
| Hosting | GitHub Pages, deployed by GitHub Actions on push to `main` | Updating means editing a file and pushing. |
| Content | Plain-text files in `content/` | Adding a progression or lick means editing a text file, no code. This also works from GitHub's web editor on the tablet. |
| MIDI | Built in later (Web MIDI in Chrome on Android); the design leaves room for it from day one | The piano supports MIDI. |

## User profile (shapes the design)

- Advanced player. The **live view stays compact**: it shows information without teaching. The **references are comprehensive**.
- Musical tastes: jazz, fusion, prog rock, game music, classical, Brazilian (samba, forró). Content and styles lean that way.

## Scope

### Live view
- **The main view is the whole form as a lead sheet:** four bars a row, chords spaced by their length, and the scale under each chord in small type (can be hidden). Section labels and simile marks (𝄎) are shown. The bar being played is highlighted, the chord sounding in it is coloured, and a thin line along the bottom shows the beat.
- **A one-line strip above the sheet:** current chord and its scale, the next chord, key, chorus and bar, and beat dots.
- **Later:** a thin keyboard strip (chord tones, tensions, avoid notes), which can be hidden.
- Transport: play/stop, tempo, transpose, loop, count-in. The controls panel can be hidden so the sheet gets the full width.
- Mixer: drums, bass and harmony volumes.
- Key practice: change key never, or after 1, 2, 4 or N choruses, moving up a 4th, up a 5th, a half step up or down, a whole step, a minor 3rd, randomly, or through a custom list of keys. The upcoming key shows in the strip, and flashes in the last two bars before the change. Optional tempo ramp (later).
- The screen stays awake while it plays.

### Styles (backing generators)
Each style defines drum, bass and comping patterns for one or more meters.

- **Jazz:** medium swing, up-tempo swing, ballad, jazz waltz (3/4), latin jazz.
- **Blues:** shuffle, slow blues.
- **Funk:** straight 16ths, half-time.
- **Brazilian:** samba (partido alto feel), bossa nova, forró (baião, xote, arrasta-pé).
- **Fusion / prog / odd meters:** straight-8th fusion, plus 5/4, 7/4, 7/8 (2+2+3, 3+2+2), 9/8, 11/8 and 3/4 rock. Each style chooses its own groupings.
- Risk: General MIDI soundfonts cover zabumba, pandeiro and surdo poorly. Plan to source specific samples or approximate them with other GM drums.

### Reference library (comprehensive)
- **Scales:** all modes of the major, melodic minor, harmonic minor and harmonic major scales; diminished (half-whole and whole-half); whole tone; augmented; bebop scales; pentatonics and hexatonics; Brazilian and other modes (e.g. the forró mixolydian ♭7 / lydian ♭7 flavour). Each page shows the intervals, the keyboard, the chords it fits, its characteristic notes and audio playback.
- **Chord–scale table:** each chord quality → its scale options, ranked, with tensions and avoid notes.
- **Progressions,** with roman-numeral analysis, playable in any style or key:
  - Jazz: major and minor ii–V–I, I–vi–ii–V, rhythm changes, blues variants (basic, jazz, bird, minor), tritone substitutions, backdoor ii–V, Coltrane changes, generic forms in the style of standards.
  - Modal and fusion: one-chord and two-chord vamps (dorian, lydian, phrygian, mixolydian ♭6), slash-chord and pedal sequences.
  - Game and classical: Andalusian cadence, ♭VI–♭VII–I, chromatic mediants, circle-of-fifths sequences, Neapolitan, Picardy third, lydian "wonder" vamps.
  - Brazilian: samba and bossa progressions, forró harmonic patterns.
- **Licks:** grouped by context (ii–V, blues, bebop enclosures, pentatonic and outside playing, fusion and odd-meter phrases, Brazilian). Shown in notation, transposable and playable at any tempo.

### Out of scope
Recording or export, accounts and sync, real songs' lead sheets, editing content inside the app (content lives in text files).

## Content format (draft)

Progressions are chord charts written as text, one file each:

```
title: Minor blues
tags: [blues, jazz]
styles: [jazz-swing, slow-blues]
key: C
time: 4/4
form: |
  | Cm7      | Fm7      | Cm7      | Cm7       |
  | Fm7      | Fm7      | Cm7      | Cm7       |
  | Ab7      | G7alt    | Cm7 Ab7  | Dm7b5 G7  |
```

- A scale is chosen for each chord automatically from the chord–scale table. You can override it per chord: `Cm7{dorian}`.
- Licks are ABC notation with metadata (context, chord, tags), which abcjs renders and plays.
- Scales and chord–scale rules are JSON data.

## Architecture

```
src/
  theory/     notes, intervals, chords, scales, chord-symbol parser, chord→scale, transposition  (pure, unit-tested)
  content/    loaders and parsers for the chart, lick and scale files
  engine/     Tone.js transport, sample loading, mixer, style pattern generators
  styles/     one module per style: drum, bass and comp patterns for each meter
  ui/         live view, library browser, reference pages, settings
  midi/       (later) Web MIDI input
content/      progressions/, licks/, scales/
```

The visuals stay in time with the audio through the Tone.js Transport plus `Tone.Draw`, so the chord display changes exactly on the beat.

## Phases

1. ✅ **Skeleton.** Vite and TypeScript PWA, GitHub Actions deploy to Pages, installed on the tablet. *Done when an icon on the tablet opens the app full screen and offline.*
2. ✅ **Theory engine.** Note and interval maths, chord-symbol parser, scales, chord→scale suggestions, transposition. Tests cover every chord quality we use.
3. ✅ **Content pipeline.** The chart format parser, plus the first content: about 10 progressions and the core scales.
4. ✅ **Playback engine.** Samples, transport, mixer, and the first two styles (medium swing, blues shuffle), including the count-in and loop.
5. ✅ **Live view.** The compact layout for a tablet on a music stand: large chord symbols, the keyboard strip, beat and form indicators.
   → **MVP: pick a progression, play it, practise over it.**
6. ✅ **More styles.** Funk, samba, bossa, forró, jazz waltz, then the odd-meter and fusion grooves.
7. ✅ **Reference library.** "Library" button, over the practice screen (the backing keeps playing):
   - **Scales:** any root; degrees, how it differs from major, keyboard, play up and down, seventh chords in the scale, chords it's a first choice for, other modes with the same notes.
   - **Chord → scale:** 19 chord types on any root, ranked scales with avoid notes; tap one to explore it.
   - **Progressions:** the lead sheet in any key with roman numerals (secondary dominants and tritone subs named by target), cadences and key areas outlined on the sheet, whole-form scales, "Practise this".
   - **Licks:** 23 licks in ABC (`content/licks`): named vocabulary (The Lick, Coltrane 1–2–3–5 cells, Barry Harris bebop scale, Pat Martino minor conversion, McCoy Tyner fourths, So What voicings, gospel crush, Picardy third, Neapolitan sixth, Mario cadence, "Shave and a haircut"…) plus idiomatic lines; notation in any key, playback with chords, tempo and swing, the note being played highlighted. No transcriptions of recorded solos: they're copyrighted and couldn't be checked note for note.
8. ✅ **Practice features.** Key cycling, tempo ramp (Speed up: +2 or +4 bpm every chorus, +5 every 2, +10 every 4, up to a ceiling; Stop returns to your tempo), remembered settings and pins, keeping the screen awake.
9. ✅ **MIDI input.** "MIDI" button in the strip (Web MIDI, Chrome; any connected input, hot-plug). Keys you hold get a dot on the keyboard strip: green chord tone, blue tension, yellow avoid note, red outside (white in ear training). After each chorus the strip shows the share of chord tones, tensions and outside notes you played.

## Added along the way
- **No-scroll layout:** two fixed strip lines (nothing jumps while playing); transport always on screen (play, tempo − / + and slider, a 3-fader mixer); the setup panel docks beside the sheet when stopped and is shelved behind ☰ Setup while playing (it opens over the stage).
- **Reharmonize on the fly** (setup): Off / Light (colours, tritone subs) / Medium (+ related ii, secondary dominants, backdoor, passing diminished, modal interchange) / Heavy (+ chromatic approach chords, Coltrane changes, faster harmonic rhythm). A fresh version every chorus; the form and bar lengths never change. "Show new chords" sets how many bars ahead reharmonized bars appear on the sheet (in blue): when played, 1, 2 or 4 bars.
- **Ear training** (setup): chords hidden on the sheet and the strip until heard (a chord shows once the next one starts), ideas and keyboard off; Stop reveals everything. "🎲 Surprise me" in the progression picker picks a random progression and key and hides its name too.
- **Library and style pickers:** grouped, full-screen tiles instead of long menus. Charts declare `group:`.
- **Pins:** up to 3 saved setups (chart, style, key, tempo, key plan, mix). The last setup and view toggles are restored at launch.
- **Scale ideas (optional, "Ideas" button):** three levels for the current position:
  - **chord:** the chord's own scales;
  - **section:** the local ii–V–I, ii–V, V–I, tritone-sub cadence or vamp around the current chord, with one scale for the whole cadence; the bars are outlined on the sheet;
  - **whole form:** scales ranked by how much of the harmony they cover.
  Tapping an idea shows it on the keyboard, against the current chord.
- **Loop** (setup): the whole form, one section (A, B…), or a range of bars, picked by number or by tapping the first and last bar on the sheet. Bars outside are dimmed; key changes, ramps and reharmonization work per pass of the loop.
- **Trading** (setup): 2s, 4s or 8s with the band, band first. During your turn the band drops to drums only, a hi-hat on 2 and 4, or silence; the strip shows BAND / YOU and flashes on the last bar before the switch.
- **Target notes** (setup, MIDI): at each chord change, the note played nearest the change (half a beat early to a beat late) should be the new chord's 3rd or 7th (sus: 4th; triads: 5th). The chord name flashes green or red; the chorus stats add 🎯 hits/attempts. Rests through a change don't count; with trading on, only your turns are scored.
- **Local key analysis:** each chord's scale is chosen in the key it is heard in, not just the chart's key. Chords in a cadence take the cadence's key (A7 → Dm7 in C: phrygian dominant; Ebmaj7 after Bb7 in rhythm changes: ionian); tritone subs get lydian dominant; a minor-seventh ii stays dorian in a minor cadence; other chords take a neighbouring cadence's key if they fit it, else the chart's.

## Open items
- Source samples: a GM soundfont for the start, then Brazilian percussion.
- Check the latency and audio quality of Tone.js on the tablet in Phase 4. This is the main technical risk.
