import type { TuneObject } from 'abcjs';
import { transposeChart, type Chart, type ChartChord } from '../content/chart';
import { lickNotes, lickTimeline, type LickTimeline } from '../content/lickAudio';
import { LICKS, lickAbc, lickGroups, type Lick } from '../content/licks';
import { getProgression, progressionGroups, PROGRESSIONS } from '../content/library';
import { IdeasEngine, ideaName } from '../engine/ideas';
import type { Player, PreviewNote } from '../engine/player';
import { parseChord } from '../theory/chords';
import { suggestScales } from '../theory/chordScale';
import { intervalName, intervalPc } from '../theory/intervals';
import { KEY_TONICS, keyName, parseKey, type Key } from '../theory/keys';
import { mod, noteName, parseNote, pitchClass, type Note } from '../theory/notes';
import { alterations, romanNumeral, scaleSevenths } from '../theory/roman';
import { SCALES, getScale, scaleNotes, type Scale, type ScaleFamily } from '../theory/scales';
import { KeyStrip, type KeyMark } from './keyStrip';
import { LeadSheet, prettySymbol } from './leadSheet';

export interface ReferenceContext {
  readonly player: Player;
  /** Load a progression (in a key) on the practice screen. */
  practice(chartId: string, key: string): void;
}

type Tab = 'scales' | 'chords' | 'progressions' | 'licks';

const TABS: { id: Tab; label: string }[] = [
  { id: 'scales', label: 'Scales' },
  { id: 'chords', label: 'Chord → scale' },
  { id: 'progressions', label: 'Progressions' },
  { id: 'licks', label: 'Licks' },
];

const FAMILY_NAMES: Record<ScaleFamily, string> = {
  major: 'Major modes',
  'melodic-minor': 'Melodic minor modes',
  'harmonic-minor': 'Harmonic minor modes',
  'harmonic-major': 'Harmonic major modes',
  symmetric: 'Symmetric',
  pentatonic: 'Pentatonic',
  hexatonic: 'Hexatonic',
  bebop: 'Bebop',
  other: 'Other',
};

/** Chord types in the chord → scale table, written as suffixes on the chosen root. */
const TABLE_ROWS = ['maj7', '6', 'maj7#11', 'm7', 'm6', 'mMaj7', 'm7b5', 'dim7', '7', '9', '13', '7sus4', '7b9', '7#9', '7#11', '7b13', '7alt', '7#5', '+'];

/** Where the library was left, for this session. */
const state = {
  tab: 'scales' as Tab,
  scale: 'dorian',
  scaleRoot: 'D',
  chordRoot: 'C',
  chart: PROGRESSIONS[0]!.id,
  chartKey: '',
  lick: LICKS[0]?.id ?? '',
  lickKey: '',
  lickTempo: 0,
  lickChords: true,
};

const ROOTS = KEY_TONICS.major;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pretty = (s: string) => s.replace(/b(?=\d)/g, '♭').replace(/#(?=\d)/g, '♯');
const nn = (n: Note) => noteName(n, true);

function rootButtons(selected: string, attr: string): string {
  return `<div class="roots">${ROOTS.map(
    (r) => `<button class="root${r === selected ? ' sel' : ''}" data-${attr}="${r}">${nn(parseNote(r))}</button>`,
  ).join('')}</div>`;
}

/** Keyboard marks for a scale on its own root: 1-3-5-7 as chord tones, the rest as colour. */
function scaleMarks(root: Note, scale: Scale): Map<number, KeyMark> {
  const rootPc = pitchClass(root);
  const marks = new Map<number, KeyMark>();
  for (const iv of scale.intervals) {
    const pc = mod(rootPc + intervalPc(iv), 12);
    marks.set(pc, { role: [1, 3, 5, 7].includes(iv.num) ? 'chord' : 'tension', label: intervalName(iv), root: pc === rootPc });
  }
  return marks;
}

/** Up and down the scale from the octave around middle C. */
function scaleRun(root: Note, scale: Scale): PreviewNote[] {
  let base = 60 + pitchClass(root);
  if (base > 66) base -= 12;
  const up = [...scale.intervals.map((iv) => base + iv.semis), base + 12];
  const midis = [...up, ...up.slice(0, -1).reverse()];
  return midis.map((midi, i) => ({ midi, t: i * 0.2, dur: i === midis.length - 1 ? 0.8 : 0.24, vel: 0.7 }));
}

/** Chord types this scale is a first-choice sound for, as symbols on the root. */
function usedOver(root: Note, scale: Scale): string[] {
  const r = noteName(root);
  return TABLE_ROWS.filter((suffix) =>
    suggestScales(parseChord(r + suffix))
      .slice(0, 4)
      .some((c) => c.scale.id === scale.id && !c.colour),
  ).map((suffix) => prettySymbol(r + suffix));
}

/** Other modes of the same parent: the notes of this scale started elsewhere. */
function siblings(root: Note, scale: Scale): { root: Note; scale: Scale }[] {
  if (scale.mode === null || scale.family === 'other') return [];
  const notes = scaleNotes(root, scale);
  return SCALES.filter((s) => s.family === scale.family && s.mode !== null && s.id !== scale.id && s.intervals.length === notes.length)
    .sort((a, b) => a.mode! - b.mode!)
    .map((s) => ({ root: notes[mod(s.mode! - scale.mode!, notes.length)]!, scale: s }));
}

/**
 * The reference library, over the practice screen (which keeps playing underneath):
 * scale explorer, chord → scale table, progression analysis and licks.
 */
export function openReference(ctx: ReferenceContext, tab?: Tab): void {
  if (document.querySelector('.ref')) return;
  if (tab) state.tab = tab;
  const overlay = document.createElement('div');
  overlay.className = 'ref';
  overlay.innerHTML = `
    <header class="ref-head">
      <nav class="tabs">${TABS.map((t) => `<button class="tab" data-tab="${t.id}">${t.label}</button>`).join('')}</nav>
      <button class="ghost close" aria-label="Close library">✕</button>
    </header>
    <div class="ref-body"></div>`;
  document.body.appendChild(overlay);
  const body = overlay.querySelector<HTMLElement>('.ref-body')!;
  const ideas = new IdeasEngine();
  let lickRender = 0;

  // The Android back gesture closes the library rather than leaving the app.
  history.pushState({ ref: true }, '', '#library');
  const onPop = () => close(false);
  window.addEventListener('popstate', onPop);
  function close(viaUi: boolean) {
    ctx.player.stopPreview();
    window.removeEventListener('popstate', onPop);
    overlay.remove();
    if (viaUi && history.state?.ref) history.back();
  }
  overlay.querySelector('.close')!.addEventListener('click', () => close(true));
  overlay.querySelector('.tabs')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.tab');
    if (b) show(b.dataset.tab as Tab);
  });

  function show(t: Tab) {
    ctx.player.stopPreview();
    state.tab = t;
    overlay.querySelectorAll<HTMLElement>('.tab').forEach((b) => b.classList.toggle('sel', b.dataset.tab === t));
    body.scrollTop = 0;
    ({ scales: renderScales, chords: renderChords, progressions: renderProgressions, licks: renderLicks })[t]();
  }

  /** Play-button helper: toggles between play and stop, resets when the phrase ends. */
  function playButton(btn: HTMLButtonElement, notes: () => PreviewNote[], onNote?: (n: PreviewNote) => void, onReset?: () => void) {
    const label = btn.textContent!;
    const reset = () => {
      btn.textContent = label;
      btn.classList.remove('active');
      onReset?.();
    };
    btn.onclick = () => {
      if (btn.classList.contains('active')) {
        ctx.player.stopPreview();
        return reset();
      }
      btn.textContent = '■ Stop';
      btn.classList.add('active');
      void ctx.player.preview(notes(), onNote, reset);
    };
  }

  // ---------- Scales ----------

  function renderScales() {
    const families = [...new Set(SCALES.map((s) => s.family))];
    body.innerHTML = `
      <div class="ref-split">
        <aside class="ref-list">${families
          .map(
            (f) => `<h3>${FAMILY_NAMES[f]}</h3>${SCALES.filter((s) => s.family === f)
              .map((s) => `<button class="item${s.id === state.scale ? ' sel' : ''}" data-scale="${s.id}">${esc(s.name)}</button>`)
              .join('')}`,
          )
          .join('')}</aside>
        <article class="ref-detail" id="scaleDetail"></article>
      </div>`;
    body.querySelector('.ref-list')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-scale]');
      if (!b) return;
      state.scale = b.dataset.scale!;
      body.querySelectorAll('.ref-list .item').forEach((x) => x.classList.toggle('sel', x === b));
      scaleDetail();
    });
    scaleDetail();
    body.querySelector('.ref-list .sel')?.scrollIntoView({ block: 'nearest' });
  }

  function scaleDetail() {
    ctx.player.stopPreview();
    const el = body.querySelector<HTMLElement>('#scaleDetail')!;
    const scale = getScale(state.scale);
    const root = parseNote(state.scaleRoot);
    const notes = scaleNotes(root, scale);
    const alt = alterations(scale);
    const chords = scaleSevenths(root, scale);
    const over = usedOver(root, scale);
    const sibs = siblings(root, scale);
    const parent = scale.mode !== null && scale.family !== 'other' && sibs.length ? `Mode ${scale.mode} of ${FAMILY_NAMES[scale.family].replace(/ modes$/, '')}` : '';
    el.innerHTML = `
      ${rootButtons(state.scaleRoot, 'root')}
      <h2>${nn(root)} ${esc(scale.name)}${scale.aliases.length ? ` <small>${esc(scale.aliases.join(', '))}</small>` : ''}</h2>
      <p class="meta">${[parent, `${notes.length} notes`, alt.length ? `vs major: ${alt.map(pretty).join(' ')}` : 'same as major'].filter(Boolean).join(' · ')}</p>
      <div class="degrees">${scale.intervals
        .map((iv, i) => `<div class="deg${alt.includes(intervalName(iv)) ? ' alt' : ''}"><b>${pretty(intervalName(iv))}</b><span>${nn(notes[i]!)}</span></div>`)
        .join('')}</div>
      <div class="keys ref-keys"></div>
      <button class="play-small" id="scalePlay">▶ Play up and down</button>
      ${
        chords.length
          ? `<h3>Seventh chords in the scale</h3><div class="chips">${chords
              .map((c) => `<span class="chip"><small>${c.numeral}</small> ${c.symbol ? prettySymbol(c.symbol) : '–'}</span>`)
              .join('')}</div>`
          : ''
      }
      ${over.length ? `<h3>First choices over</h3><div class="chips">${over.map((s) => `<span class="chip">${s}</span>`).join('')}</div>` : ''}
      ${
        sibs.length
          ? `<h3>Same notes as</h3><div class="chips">${sibs
              .map((s) => `<button class="chip link" data-scale="${s.scale.id}" data-root="${noteName(s.root)}">${nn(s.root)} ${esc(s.scale.name)}</button>`)
              .join('')}</div>`
          : ''
      }`;
    const keys = new KeyStrip(el.querySelector('.ref-keys')!);
    keys.show(scaleMarks(root, scale));
    keys.baseMidi = 60 + pitchClass(root) > 66 ? 48 : 60;
    playButton(el.querySelector('#scalePlay')!, () => scaleRun(root, scale), (n) => keys.flash(n.midi));
    el.querySelector('.roots')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-root]');
      if (!b) return;
      state.scaleRoot = b.dataset.root!;
      scaleDetail();
    });
    el.querySelectorAll<HTMLElement>('.chip.link').forEach((b) =>
      b.addEventListener('click', () => {
        // Keep a familiar spelling for the root (D♭ rather than C♯).
        const pc = pitchClass(parseNote(b.dataset.root!));
        state.scaleRoot = ROOTS[pc]!;
        state.scale = b.dataset.scale!;
        renderScales();
      }),
    );
  }

  // ---------- Chord → scale ----------

  function renderChords() {
    const r = state.chordRoot;
    body.innerHTML = `
      <div class="ref-page">
        ${rootButtons(r, 'root')}
        <p class="meta">First choices in order, then colour. Struck-through degrees are avoid notes. Tap a scale to explore it.</p>
        <table class="cs-table"><tbody>${TABLE_ROWS.map((suffix) => {
          const chord = parseChord(r + suffix);
          const choices = suggestScales(chord).slice(0, 4);
          return `<tr><th><b>${prettySymbol(r + suffix)}</b><small>${chord.intervals.map((iv) => pretty(intervalName(iv))).join(' ')}</small></th>${choices
            .map(
              (c) => `<td><button class="cs" data-scale="${c.scale.id}" data-root="${r}">
                <span>${esc(c.scale.name)}${c.colour ? ' <small>colour</small>' : ''}</span>
                <small>${c.degrees.map((d) => `<i class="${d.role}">${pretty(d.label)}</i>`).join(' ')}</small></button></td>`,
            )
            .join('')}</tr>`;
        }).join('')}</tbody></table>
      </div>`;
    body.querySelector('.ref-page')!.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const root = t.closest<HTMLElement>('.root');
      if (root) {
        state.chordRoot = root.dataset.root!;
        return renderChords();
      }
      const cs = t.closest<HTMLElement>('.cs');
      if (cs) {
        state.scale = cs.dataset.scale!;
        state.scaleRoot = cs.dataset.root!;
        show('scales');
      }
    });
  }

  // ---------- Progressions ----------

  function renderProgressions() {
    body.innerHTML = `
      <div class="ref-split">
        <aside class="ref-list">${progressionGroups()
          .map(
            (g) => `<h3>${esc(g.name)}</h3>${g.charts
              .map((c) => `<button class="item${c.id === state.chart ? ' sel' : ''}" data-chart="${c.id}">${esc(c.title)}</button>`)
              .join('')}`,
          )
          .join('')}</aside>
        <article class="ref-detail" id="chartDetail"></article>
      </div>`;
    body.querySelector('.ref-list')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-chart]');
      if (!b) return;
      state.chart = b.dataset.chart!;
      state.chartKey = '';
      body.querySelectorAll('.ref-list .item').forEach((x) => x.classList.toggle('sel', x === b));
      chartDetail();
    });
    chartDetail();
    body.querySelector('.ref-list .sel')?.scrollIntoView({ block: 'nearest' });
  }

  function chartDetail() {
    const el = body.querySelector<HTMLElement>('#chartDetail')!;
    const original = getProgression(state.chart) ?? PROGRESSIONS[0]!;
    const tonics = KEY_TONICS[original.key.mode];
    const home = tonics.find((t) => pitchClass(parseKey(t).tonic) === pitchClass(original.key.tonic)) ?? tonics[0]!;
    const keyStr = state.chartKey && tonics.includes(state.chartKey) ? state.chartKey : home;
    const key: Key = { tonic: parseKey(keyStr).tonic, mode: original.key.mode };
    const chart: Chart = transposeChart(original, key);
    // The same cadence often comes back (rhythm changes has a dozen ii–Vs): one chip per kind and key.
    const byLabel = new Map<string, number[][]>();
    for (const a of ideas.allAreas(chart)) byLabel.set(a.label, [...(byLabel.get(a.label) ?? []), [...a.bars]]);
    const areas = [...byLabel].map(([label, groups]) => ({
      label,
      bars: groups.flat(),
      ranges: groups.map((b) => (b.length > 1 ? `${b[0]! + 1}–${b.at(-1)! + 1}` : `${b[0]! + 1}`)),
    }));
    const form = ideas.ideas(chart, 0, null).form;

    el.innerHTML = `
      <h2>${esc(chart.title)}</h2>
      <p class="meta">${[
        `<select id="chartKey">${tonics.map((t) => `<option value="${t}"${t === keyStr ? ' selected' : ''}>${keyName({ tonic: parseKey(t).tonic, mode: chart.key.mode }, true)}</option>`).join('')}</select>`,
        `${chart.time.beats}/${chart.time.unit}`,
        `${chart.bars.length} bars`,
        chart.tags.map(esc).join(', '),
      ]
        .filter(Boolean)
        .join(' · ')}</p>
      ${chart.description ? `<p>${esc(chart.description)}</p>` : ''}
      <div class="sheet ref-sheet"></div>
      <p class="meta">Under each chord: its function in ${keyName(chart.key, true)}. V7/x is a secondary dominant (the V of x), subV7 a tritone substitute.</p>
      <h3>Cadences and key areas</h3>
      <div class="chips">${
        areas.length
          ? areas
              .map((a, i) => `<button class="chip link" data-area="${i}">${esc(a.label)} <small>${a.bars.length > 1 ? 'bars' : 'bar'} ${a.ranges.join(', ')}</small></button>`)
              .join('')
          : '<span class="none">No ii–V or V–I motion: a modal or vamp-based form.</span>'
      }</div>
      <h3>Scales over the whole form</h3>
      <div class="chips">${form
        .map((f) => `<span class="chip">${ideaName(f)}${f.coverage !== undefined ? ` <small>${Math.round(f.coverage * 100)}%</small>` : ''}</span>`)
        .join('')}</div>
      <button class="play-small accent" id="practiceThis">Practise this in ${keyName(chart.key, true)} →</button>`;

    // Roman numerals under the chords; the next chord (wrapping round) tells a secondary dominant from a plain one.
    const flat: ChartChord[] = chart.bars.flatMap((b) => b.chords.filter((c) => c.chord));
    const nextOf = new Map<ChartChord, ChartChord>(flat.map((c, i) => [c, flat[(i + 1) % flat.length]!]));
    const sheet = new LeadSheet(el.querySelector('.ref-sheet')!);
    sheet.subText = (cc) => (cc.chord ? romanNumeral(cc.chord, chart.key, nextOf.get(cc)?.chord) : '');
    sheet.render(chart);

    el.querySelector<HTMLSelectElement>('#chartKey')!.onchange = (e) => {
      state.chartKey = (e.target as HTMLSelectElement).value;
      chartDetail();
    };
    el.querySelectorAll<HTMLElement>('[data-area]').forEach((b) =>
      b.addEventListener('click', () => {
        const on = !b.classList.contains('sel');
        el.querySelectorAll('[data-area]').forEach((x) => x.classList.remove('sel'));
        b.classList.toggle('sel', on);
        sheet.markArea(on ? areas[Number(b.dataset.area)]!.bars : null);
      }),
    );
    el.querySelector<HTMLButtonElement>('#practiceThis')!.onclick = () => {
      close(true);
      ctx.practice(chart.id, keyStr);
    };
  }

  // ---------- Licks ----------

  function renderLicks() {
    if (!LICKS.length) {
      body.innerHTML = '<p class="meta">No licks yet: add .abc files to content/licks.</p>';
      return;
    }
    body.innerHTML = `
      <div class="ref-split">
        <aside class="ref-list">${lickGroups()
          .map(
            (g) => `<h3>${esc(g.name)}</h3>${g.licks
              .map((l) => `<button class="item${l.id === state.lick ? ' sel' : ''}" data-lick="${l.id}">${esc(l.title)}</button>`)
              .join('')}`,
          )
          .join('')}</aside>
        <article class="ref-detail" id="lickDetail"></article>
      </div>`;
    body.querySelector('.ref-list')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lick]');
      if (!b) return;
      state.lick = b.dataset.lick!;
      state.lickKey = '';
      state.lickTempo = 0;
      body.querySelectorAll('.ref-list .item').forEach((x) => x.classList.toggle('sel', x === b));
      void lickDetail();
    });
    void lickDetail();
    body.querySelector('.ref-list .sel')?.scrollIntoView({ block: 'nearest' });
  }

  async function lickDetail() {
    ctx.player.stopPreview();
    const run = ++lickRender;
    const el = body.querySelector<HTMLElement>('#lickDetail')!;
    const lick: Lick = LICKS.find((l) => l.id === state.lick) ?? LICKS[0]!;
    const tonics = KEY_TONICS[lick.key.mode];
    const homePc = pitchClass(lick.key.tonic);
    const home = tonics.find((t) => pitchClass(parseKey(t).tonic) === homePc) ?? tonics[0]!;
    const keyStr = state.lickKey && tonics.includes(state.lickKey) ? state.lickKey : home;
    const to = parseKey(keyStr).tonic;
    // Smallest move: from a fourth down to a tritone up.
    const semis = mod(pitchClass(to) - homePc + 5, 12) - 5;
    const tempo = state.lickTempo || lick.tempo;
    const toKey: Key = { tonic: to, mode: lick.key.mode };

    el.innerHTML = `
      <h2>${esc(lick.title)}</h2>
      <p class="meta">${esc(lick.context)} · written in ${keyName(lick.key, true)} · ${lick.tags.map(esc).join(', ')}</p>
      ${lick.description ? `<p>${esc(lick.description)}</p>` : ''}
      <div class="lick-controls">
        <label>Key <select id="lickKey">${tonics
          .map((t) => `<option value="${t}"${t === keyStr ? ' selected' : ''}>${keyName({ tonic: parseKey(t).tonic, mode: lick.key.mode }, true)}</option>`)
          .join('')}</select></label>
        <label>Tempo <span id="lickTempoVal">${tempo}</span><input id="lickTempo" type="range" min="50" max="280" step="5" value="${tempo}"></label>
        <label class="check"><input id="lickChords" type="checkbox"${state.lickChords ? ' checked' : ''}> Chords</label>
        <button class="play-small" id="lickPlay">▶ Play</button>
      </div>
      <div class="notation" id="notation"><span class="meta">Loading notation…</span></div>
      <div class="keys ref-keys"></div>`;

    const keys = new KeyStrip(el.querySelector('.ref-keys')!);
    keys.baseMidi = 60;
    el.querySelector<HTMLSelectElement>('#lickKey')!.onchange = (e) => {
      state.lickKey = (e.target as HTMLSelectElement).value;
      void lickDetail();
    };
    const tempoInput = el.querySelector<HTMLInputElement>('#lickTempo')!;
    tempoInput.oninput = () => {
      state.lickTempo = Number(tempoInput.value);
      el.querySelector('#lickTempoVal')!.textContent = tempoInput.value;
    };
    el.querySelector<HTMLInputElement>('#lickChords')!.onchange = (e) => {
      state.lickChords = (e.target as HTMLInputElement).checked;
    };

    const abcjs = (await import('abcjs')).default;
    if (run !== lickRender) return;
    const notation = el.querySelector<HTMLElement>('#notation')!;
    notation.innerHTML = '';
    const [tune] = abcjs.renderAbc(notation, lickAbc(lick), {
      visualTranspose: semis,
      responsive: 'resize',
      add_classes: true,
      foregroundColor: 'currentColor',
      paddingtop: 4,
      paddingbottom: 4,
      paddingleft: 4,
      paddingright: 4,
    }) as TuneObject[];
    if (!tune) return;
    const timeline: LickTimeline = lickTimeline(tune);
    const marks = new Map<number, KeyMark>([[pitchClass(toKey.tonic), { role: 'chord', label: '1', root: true }]]);
    keys.show(marks);

    let lit: { unhighlight?: () => void } | undefined;
    const highlight = (n: PreviewNote) => {
      keys.flash(n.midi);
      lit?.unhighlight?.();
      const item = n.tag !== undefined ? (tune.getElementFromChar(n.tag) as unknown as { abselem?: { highlight(k?: string, c?: string): void; unhighlight(k?: string, c?: string): void } } | null) : null;
      const abs = item?.abselem;
      if (abs) {
        abs.highlight(undefined, '#f5a524');
        lit = { unhighlight: () => abs.unhighlight(undefined, 'currentColor') };
      }
    };
    playButton(
      el.querySelector('#lickPlay')!,
      () =>
        lickNotes(tune, timeline, {
          semis,
          bpm: state.lickTempo || lick.tempo,
          swing: lick.swing,
          chords: state.lickChords,
          from: lick.key.tonic,
          to,
        }),
      highlight,
      () => {
        lit?.unhighlight?.();
        lit = undefined;
      },
    );
  }

  show(state.tab);
}
