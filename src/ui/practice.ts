import type { Bar, Chart, ChartChord } from '../content/chart';
import { PROGRESSIONS, getProgression, progressionGroups } from '../content/library';
import { STYLE_INFO, styleName, type StyleId } from '../content/styles';
import { scaleFor } from '../engine/harmony';
import { IdeasEngine, ideaName, type Ideas, type ScaleIdea } from '../engine/ideas';
import { KEY_STEPS, NO_KEY_PLAN, parseKeyList, type KeyStep } from '../engine/keyPlan';
import { Player, type Position, type TempoRamp } from '../engine/player';
import { REHARM_LEVELS, sameChords, type ReharmLevel } from '../engine/reharm';
import type { Part } from '../engine/types';
import { KEY_TONICS, keyName, parseKey, type Key } from '../theory/keys';
import { noteName, pitchClass } from '../theory/notes';
import { MidiInput } from '../engine/midiIn';
import { KeyStrip, type PlayedClass } from './keyStrip';
import { LeadSheet, prettySymbol } from './leadSheet';
import { openPicker } from './picker';
import { openReference } from './reference';
import { MAX_PINS, loadLast, loadPins, loadPrefs, saveLast, savePins, savePrefs, type Setup } from './setups';

type Level = 'chord' | 'section' | 'form';
const PARTS: { part: Part; icon: string; name: string }[] = [
  { part: 'drums', icon: '🥁', name: 'Drums' },
  { part: 'bass', icon: '🎸', name: 'Bass' },
  { part: 'harmony', icon: '🎹', name: 'Harmony' },
];
const CUES = [
  { v: 0, label: 'When played (surprise)' },
  { v: 1, label: '1 bar ahead' },
  { v: 2, label: '2 bars ahead' },
  { v: 4, label: '4 bars ahead' },
];
const SURPRISE = '__surprise';
const RAMPS: { id: string; label: string; ramp: Omit<TempoRamp, 'max'> | null }[] = [
  { id: 'off', label: 'Steady', ramp: null },
  { id: '2x1', label: '+2 every chorus', ramp: { step: 2, every: 1 } },
  { id: '4x1', label: '+4 every chorus', ramp: { step: 4, every: 1 } },
  { id: '5x2', label: '+5 every 2 choruses', ramp: { step: 5, every: 2 } },
  { id: '10x4', label: '+10 every 4 choruses', ramp: { step: 10, every: 4 } },
];

/**
 * Practice screen: status strip, lead sheet, optional scale ideas and keyboard; the setup
 * panel docks beside it when stopped and is shelved behind ☰ while playing; the transport
 * (play, tempo, mixer) stays put at the bottom. Nothing scrolls.
 */
export function mountPractice(root: HTMLElement): void {
  const player = new Player();
  const ideasEngine = new IdeasEngine();
  const prefs = loadPrefs();
  document.addEventListener('visibilitychange', () => player.handleVisibility());

  root.innerHTML = `
    <main class="practice">
      <section class="stage">
        <header class="strip">
          <div class="line1">
            <div class="now-chord"><b id="chord">–</b><span id="scale"></span></div>
            <div class="next">next <b id="next">–</b></div>
            <div class="beats" id="beats"></div>
          </div>
          <div class="line2">
            <div class="info"><span id="pos">–</span><span class="keychange" id="keychange"></span><span class="midi-stats" id="midiStats"></span><span class="status" id="status"></span></div>
            <div class="tools">
              <button id="libBtn" class="ghost" title="Scales, chords, progressions and licks">Library</button>
              <button id="ideasBtn" class="ghost" title="Scale ideas">Ideas</button>
              <button id="scalesBtn" class="ghost" title="Scale names on the sheet">Scales</button>
              <button id="keysBtn" class="ghost" title="Keyboard">Keys</button>
              <button id="midiBtn" class="ghost" title="Show what you play on a MIDI keyboard">MIDI</button>
            </div>
          </div>
        </header>
        <div class="ideas" id="ideas"></div>
        <div class="sheet" id="sheet"></div>
        <div class="keys" id="keys"></div>
      </section>
      <section class="setup" id="setup">
        <div class="pins" id="pins"></div>
        <label class="wide">Progression <button id="chartBtn" class="pick"></button></label>
        <label class="wide">Style <button id="styleBtn" class="pick"></button></label>
        <label>Key <select id="key"></select></label>
        <label>Change key
          <span class="pair">
            <select id="every">
              <option value="0">Never</option>
              <option value="1">Every chorus</option>
              <option value="2">Every 2 choruses</option>
              <option value="4">Every 4 choruses</option>
              <option value="n">Every … choruses</option>
            </select>
            <input id="everyN" type="number" min="1" max="99" value="3" hidden>
          </span>
        </label>
        <label id="stepRow">Move by
          <span class="pair">
            <select id="step">${KEY_STEPS.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}</select>
            <input id="customKeys" type="text" placeholder="C Eb Gb A" hidden>
          </span>
        </label>
        <label>Speed up · up to bpm
          <span class="pair">
            <select id="ramp">${RAMPS.map((r) => `<option value="${r.id}">${r.label}</option>`).join('')}</select>
            <input id="rampMax" type="number" min="40" max="320" step="2" title="Up to (bpm)">
          </span>
        </label>
        <label>Reharmonize <select id="reharm">${REHARM_LEVELS.map((l) => `<option value="${l.id}">${l.label}</option>`).join('')}</select></label>
        <label id="cueRow">Show new chords <select id="cue">${CUES.map((c) => `<option value="${c.v}">${c.label}</option>`).join('')}</select></label>
        <label class="check"><input id="ear" type="checkbox"> Ear training: hide chords until heard</label>
      </section>
      <footer class="transport">
        <button id="play" class="play">Play</button>
        <div class="tempo">
          <button class="ghost step" id="tempoDown" aria-label="Slower">−</button>
          <span class="bpm"><b id="tempoVal"></b><small>bpm</small></span>
          <button class="ghost step" id="tempoUp" aria-label="Faster">+</button>
          <input id="tempo" type="range" min="40" max="320" step="2">
        </div>
        <div class="mixer">${PARTS.map(
          (p) => `<label title="${p.name}"><input class="vfader" data-part="${p.part}" type="range" min="0" max="1" step="0.01"><span>${p.icon}</span></label>`,
        ).join('')}</div>
        <button id="panelBtn" class="ghost setup-btn" title="Progression, style, key, reharmonization">☰ Setup</button>
      </footer>
    </main>`;

  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const practiceEl = root.querySelector<HTMLElement>('.practice')!;
  const keySel = $<HTMLSelectElement>('key');
  const tempo = $<HTMLInputElement>('tempo');
  const everySel = $<HTMLSelectElement>('every');
  const everyN = $<HTMLInputElement>('everyN');
  const stepSel = $<HTMLSelectElement>('step');
  const customKeys = $<HTMLInputElement>('customKeys');
  const reharmSel = $<HTMLSelectElement>('reharm');
  const cueSel = $<HTMLSelectElement>('cue');
  const earBox = $<HTMLInputElement>('ear');
  const rampSel = $<HTMLSelectElement>('ramp');
  const rampMax = $<HTMLInputElement>('rampMax');
  const playBtn = $<HTMLButtonElement>('play');
  const volumeInputs = [...root.querySelectorAll<HTMLInputElement>('input[data-part]')];
  const sheet = new LeadSheet($('sheet'));
  const keys = new KeyStrip($('keys'));

  let chart: Chart = PROGRESSIONS[0]!;
  let style: StyleId = chart.styles[0]!;
  let ideas: Ideas | null = null;
  let kb: { level: Level; index: number } = { level: 'chord', index: 0 };
  let at: { bar: number; cc: ChartChord | null } = { bar: 0, cc: null };
  /** Ear training: chords stay hidden until played, and everything shows again after Stop. */
  let revealed = true;
  /** The progression was picked at random, so its name and key are hidden too. */
  let surprise = false;
  /** Setup panel opened over the stage while playing. */
  let overlayOpen = false;

  const earHidden = () => earBox.checked && !revealed;

  // ---------- Setup ----------

  function currentSetup(): Setup {
    return {
      chart: chart.id,
      style,
      key: keySel.value,
      tempo: baseTempo,
      every: everySel.value,
      everyN: Number(everyN.value) || 3,
      step: stepSel.value as KeyStep,
      customKeys: customKeys.value,
      volumes: { drums: player.getVolume('drums'), bass: player.getVolume('bass'), harmony: player.getVolume('harmony') },
      reharm: Number(reharmSel.value) as ReharmLevel,
      cue: Number(cueSel.value),
      ear: earBox.checked,
      ramp: rampSel.value,
      rampMax: Number(rampMax.value) || undefined,
    };
  }

  function applySetup(s: Partial<Setup> & { chart: string }, opts: { surprise?: boolean } = {}) {
    player.stop();
    surprise = !!opts.surprise;
    chart = getProgression(s.chart) ?? PROGRESSIONS[0]!;
    player.setChart(chart);
    const tonics = KEY_TONICS[chart.key.mode];
    keySel.innerHTML = tonics.map((t) => `<option value="${t}">${keyName({ tonic: parseKey(t).tonic, mode: chart.key.mode }, true)}</option>`).join('');
    const home = tonics.find((t) => pitchClass(parseKey(t).tonic) === pitchClass(chart.key.tonic)) ?? tonics[0]!;
    keySel.value = s.key && tonics.includes(s.key) ? s.key : home;
    if (keySel.value !== home) player.setKey({ tonic: parseKey(keySel.value).tonic, mode: chart.key.mode });
    setStyle(s.style ?? chart.styles[0]!);
    setTempo(s.tempo ?? chart.tempo);
    if (s.every !== undefined) everySel.value = s.every;
    if (s.everyN !== undefined) everyN.value = String(s.everyN);
    if (s.step) stepSel.value = s.step;
    if (s.customKeys !== undefined) customKeys.value = s.customKeys;
    if (s.reharm !== undefined) reharmSel.value = String(s.reharm);
    if (s.cue !== undefined) cueSel.value = String(s.cue);
    if (s.ear !== undefined) earBox.checked = s.ear;
    rampSel.value = s.ramp && RAMPS.some((r) => r.id === s.ramp) ? s.ramp : rampSel.value || 'off';
    rampMax.value = String(s.rampMax ?? Math.min(320, Number(tempo.value) + 40));
    for (const input of volumeInputs) {
      const part = input.dataset.part as Part;
      const v = s.volumes?.[part] ?? player.getVolume(part);
      player.setVolume(part, v);
      input.value = String(v);
    }
    revealed = !earBox.checked;
    applyKeyPlan();
    applyReharm();
    applyRamp();
    showIdle();
    changed();
  }

  function setStyle(id: StyleId) {
    style = id;
    void player.setStyle(id);
    $('styleBtn').textContent = styleName(id);
  }

  /** The tempo you set; a ramp speeds up from here and Stop comes back to it. */
  let baseTempo = 120;
  function setTempo(v: number) {
    v = Math.max(40, Math.min(320, v));
    baseTempo = v;
    showTempo(v);
    player.tempo = v;
  }
  function showTempo(v: number) {
    tempo.value = String(v);
    $('tempoVal').textContent = `${v}`;
    const r = player.ramp;
    $('tempoVal').classList.toggle('ramping', !!r && player.status !== 'stopped');
  }

  function applyRamp() {
    const r = RAMPS.find((x) => x.id === rampSel.value)?.ramp ?? null;
    rampMax.classList.toggle('off', !r);
    rampMax.disabled = !r;
    const max = Math.max(40, Math.min(320, Number(rampMax.value) || baseTempo + 40));
    player.ramp = r ? { ...r, max } : null;
  }

  function applyKeyPlan() {
    const n = everySel.value === 'n' ? Math.max(1, Number(everyN.value) || 1) : Number(everySel.value);
    everyN.hidden = everySel.value !== 'n';
    $('stepRow').classList.toggle('off', n === 0);
    const step = stepSel.value as KeyStep;
    customKeys.hidden = step !== 'custom';
    const { keys: custom, bad } = parseKeyList(customKeys.value, chart.key.mode);
    customKeys.classList.toggle('invalid', bad.length > 0);
    player.setKeyPlan(n === 0 ? NO_KEY_PLAN : { every: n, step, custom });
  }

  function applyReharm() {
    const level = Number(reharmSel.value) as ReharmLevel;
    $('cueRow').classList.toggle('off', level === 0);
    player.setReharm(level, Number(cueSel.value));
  }

  /** Remember the setup for the next launch. */
  const changed = () => saveLast(currentSetup());

  // ---------- Pins ----------

  let pins = loadPins();
  function renderPins() {
    const used = pins.filter(Boolean).length;
    $('pins').innerHTML =
      pins
        .map((p, i) =>
          p
            ? `<div class="pin"><button class="pin-load" data-i="${i}"><b>${getProgression(p.chart)?.title ?? p.chart}</b>
                 <small>${styleName(p.style)} · ${p.key} · ${p.tempo}${p.every !== '0' ? ' · keys ↻' : ''}${p.ramp && p.ramp !== 'off' ? ' · ↗' : ''}${p.reharm ? ' · reharm' : ''}${p.ear ? ' · ear' : ''}</small></button>
                 <button class="pin-del" data-i="${i}" aria-label="Unpin">✕</button></div>`
            : '',
        )
        .join('') + (used < MAX_PINS ? `<button class="pin-add">📌 Pin (${used}/${MAX_PINS})</button>` : '');
  }
  $('pins').addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    const i = Number(t.dataset.i);
    if (t.classList.contains('pin-load') && pins[i]) return applySetup(pins[i]!);
    if (t.classList.contains('pin-add')) pins[pins.indexOf(null)] = currentSetup();
    else if (t.classList.contains('pin-del')) pins[i] = null;
    pins = [...pins.filter(Boolean), ...pins.filter((p) => !p)];
    savePins(pins);
    renderPins();
  });

  // ---------- Display ----------

  function showStrip(cc: ChartChord | null, next: ChartChord | null) {
    if (earHidden()) {
      $('chord').textContent = '?';
      $('scale').textContent = '';
      $('next').textContent = '?';
      return;
    }
    $('chord').textContent = cc ? prettySymbol(cc.symbol) : '–';
    const s = cc?.chord ? scaleFor(cc, player.chart!.key) : null;
    $('scale').textContent = s && cc?.chord ? `${noteName(cc.chord.root, true)} ${s.name}` : '';
    $('next').textContent = next ? prettySymbol(next.symbol) : '–';
  }

  function pickedIdea(): ScaleIdea | undefined {
    if (!ideas) return undefined;
    const list = kb.level === 'chord' ? ideas.chord : kb.level === 'section' ? (ideas.section?.ideas ?? []) : ideas.form;
    return list[kb.index];
  }

  /** Chord-, section- and form-level scale ideas, the section outline, and the keyboard. */
  function showHelpers(bar: number, cc: ChartChord | null) {
    at = { bar, cc };
    const c = player.chart!;
    if (earHidden()) {
      ideas = null;
      keys.show(new Map());
      showPlayed();
      sheet.markArea(null);
      $('ideas').innerHTML = '<p class="none">Ear training: ideas and keyboard come back when you stop.</p>';
      return;
    }
    ideas = prefs.showIdeas ? ideasEngine.ideas(c, bar, cc) : null;
    // The keyboard shows the chosen idea; the chord's own scale when none is chosen.
    const picked = kb.level === 'chord' && kb.index === 0 ? undefined : pickedIdea();
    keys.update(cc, c.key, picked);
    showPlayed();
    sheet.markArea(ideas?.section ? ideas.section.area.bars : null);
    if (!ideas) return;
    const col = (level: Level, title: string, list: readonly ScaleIdea[], empty: string) => `
      <div class="idea-col${kb.level === level ? ' on' : ''}">
        <h4>${title}</h4>
        <div class="idea-list">${
          list.length
            ? list
                .map(
                  (idea, i) =>
                    `<button class="idea${kb.level === level && kb.index === i ? ' sel' : ''}" data-level="${level}" data-i="${i}">${ideaName(idea)}${
                      idea.coverage !== undefined ? ` <small>${Math.round(idea.coverage * 100)}%</small>` : ''
                    }</button>`,
                )
                .join('')
            : `<span class="none">${empty}</span>`
        }</div>
      </div>`;
    const sec = ideas.section;
    const secBars = sec ? `bar${sec.area.bars.length > 1 ? 's' : ''} ${sec.area.bars.map((b) => b + 1).join(', ')}` : '';
    $('ideas').innerHTML =
      col('chord', `Chord · ${cc ? prettySymbol(cc.symbol) : '–'}`, ideas.chord, '—') +
      col('section', sec ? `${sec.area.label} <small>${secBars}</small>` : 'Section', sec?.ideas ?? [], 'No cadence or vamp here') +
      col('form', 'Whole form', ideas.form, '—');
  }

  $('ideas').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.idea');
    if (!b) return;
    kb = { level: b.dataset.level as Level, index: Number(b.dataset.i) };
    showHelpers(at.bar, at.cc);
  });

  function showSetupLabels() {
    const hide = surprise && earHidden();
    $('chartBtn').textContent = hide ? '🎲 Surprise (stop to reveal)' : chart.title;
    keySel.classList.toggle('concealed', hide);
  }

  function showIdle() {
    const c = player.chart;
    if (!c) return;
    sheet.setMasked(earBox.checked);
    sheet.render(c);
    sheet.update(null);
    sheet.applyMask(revealed ? { bar: c.bars.length, beat: 0 } : null);
    const first = c.bars[0]!.chords[0]!;
    showStrip(first, c.bars[1]?.chords[0] ?? null);
    showHelpers(0, first);
    $('pos').textContent = `${earHidden() ? '?' : keyName(c.key, true)} · ${c.time.beats}/${c.time.unit} · ${c.bars.length} bars`;
    $('beats').innerHTML = Array.from({ length: c.time.beats }, () => '<i></i>').join('');
    $('keychange').textContent = '';
    showSetupLabels();
    layout();
  }

  function showKeyChange(p: Position) {
    const el = $('keychange');
    if (!p.nextKey || p.keyChangeIn === null) {
      el.textContent = '';
      el.className = 'keychange';
      return;
    }
    const k = earHidden() ? 'new key' : keyName(p.nextKey, true);
    el.textContent = p.keyChangeIn === 1 ? `→ ${k} next chorus` : `→ ${k} in ${p.keyChangeIn} choruses`;
    const soon = p.keyChangeIn === 1 && !p.countIn && p.bar >= p.chart.bars.length - 2;
    el.className = `keychange${p.keyChangeIn === 1 ? ' next' : ''}${soon ? ' soon' : ''}`;
  }

  function syncKeySelect(key: Key) {
    const t = KEY_TONICS[key.mode].find((x) => pitchClass(parseKey(x).tonic) === pitchClass(key.tonic));
    if (t && keySel.value !== t) keySel.value = t;
  }

  /** Bars to show as actually played: within `cue` bars ahead, this chorus or the next. */
  function reharmView(p: Position): Map<number, Bar> {
    const out = new Map<number, Bar>();
    if (player.reharmLevel === 0) return out;
    const n = p.chart.bars.length;
    const cur = p.countIn ? -1 : p.bar;
    for (let i = 0; i < n; i++) {
      const ahead = i - cur;
      const bar = ahead >= 0 ? (ahead <= p.cue ? p.bars[i] : undefined) : ahead + n <= p.cue ? p.nextBars?.[i] : undefined;
      if (bar && !sameChords(bar, p.chart.bars[i]!)) out.set(i, bar);
    }
    return out;
  }

  let lastShown = '';
  player.onPosition = (p) => {
    if (sheet.rendered !== p.chart) sheet.render(p.chart);
    sheet.setOverrides(reharmView(p));
    sheet.update(p);
    sheet.applyMask(p.countIn ? null : { bar: p.bar, beat: p.beat });
    if (p.countIn) {
      $('chord').textContent = `${p.beat + 1}`;
      $('scale').textContent = 'count-in';
      $('next').textContent = earHidden() ? '?' : p.next ? prettySymbol(p.next.symbol) : '–';
    } else {
      showStrip(p.chord, p.next);
      // Helpers only need refreshing when the chord (or key) changes.
      const sig = `${p.bar}|${p.chord?.symbol}|${keyName(p.chart.key)}`;
      if (sig !== lastShown) {
        lastShown = sig;
        showHelpers(p.bar, p.chord);
      }
    }
    $('pos').textContent = p.countIn ? 'count-in' : `${earHidden() ? '' : `${keyName(p.chart.key, true)} · `}chorus ${p.chorus + 1} · bar ${p.bar + 1}`;
    $('beats').innerHTML = Array.from({ length: p.chart.time.beats }, (_, i) => `<i class="${i === p.beat ? 'on' : ''}"></i>`).join('');
    showKeyChange(p);
    syncKeySelect(p.chart.key);
    midiPosition(p);
  };
  player.onStatus = (s, detail) => {
    playBtn.textContent = s === 'stopped' ? 'Play' : s === 'loading' ? 'Loading…' : 'Stop';
    playBtn.classList.toggle('active', s !== 'stopped');
    $('status').textContent = detail ?? '';
    if (s === 'stopped') {
      // A ramp may have sped things up: come back to the tempo you set.
      setTempo(baseTempo);
      midiPosition(null);
      lastShown = '';
      revealed = true;
      overlayOpen = false;
      showIdle();
    }
    layout();
  };

  // ---------- Controls ----------

  $('chartBtn').onclick = () =>
    openPicker(
      'Progression',
      [
        { name: 'Ear training', items: [{ id: SURPRISE, label: '🎲 Surprise me', sub: 'Random progression and key, hidden until you stop' }] },
        ...progressionGroups().map((g) => ({
          name: g.name,
          items: g.charts.map((c) => ({ id: c.id, label: c.title, sub: `${keyName(c.key, true)} · ${c.time.beats}/${c.time.unit} · ${c.bars.length} bars` })),
        })),
      ],
      surprise ? '' : chart.id,
      (id) => {
        if (id !== SURPRISE) return applySetup({ ...currentSetup(), chart: id, key: undefined, style: undefined, tempo: undefined });
        const pick = PROGRESSIONS[Math.floor(Math.random() * PROGRESSIONS.length)]!;
        const tonics = KEY_TONICS[pick.key.mode];
        earBox.checked = true;
        applySetup({ ...currentSetup(), chart: pick.id, key: tonics[Math.floor(Math.random() * tonics.length)], style: undefined, tempo: undefined, ear: true }, { surprise: true });
      },
    );

  $('styleBtn').onclick = () => {
    const groups = [...new Set(STYLE_INFO.map((s) => s.group))];
    openPicker(
      'Style',
      [
        { name: `Suggested for this progression`, items: chart.styles.map((id) => ({ id, label: styleName(id) })) },
        ...groups.map((g) => ({ name: g, items: STYLE_INFO.filter((s) => s.group === g).map((s) => ({ id: s.id, label: s.name })) })),
      ],
      style,
      (id) => {
        setStyle(id as StyleId);
        changed();
      },
    );
  };

  keySel.onchange = () => {
    player.setKey({ tonic: parseKey(keySel.value).tonic, mode: chart.key.mode });
    if (player.status === 'stopped') showIdle();
    changed();
  };
  tempo.oninput = () => {
    setTempo(Number(tempo.value));
    changed();
  };
  const nudge = (d: number) => () => {
    setTempo(Number(tempo.value) + d);
    changed();
  };
  $('tempoDown').onclick = nudge(-4);
  $('tempoUp').onclick = nudge(4);
  for (const input of volumeInputs) {
    input.oninput = () => {
      player.setVolume(input.dataset.part as Part, Number(input.value));
      changed();
    };
  }
  for (const el of [everySel, everyN, stepSel, customKeys]) {
    el.oninput = el.onchange = () => {
      applyKeyPlan();
      changed();
    };
  }
  rampSel.onchange = rampMax.onchange = () => {
    applyRamp();
    changed();
  };
  player.onTempo = (bpm) => showTempo(bpm);
  reharmSel.onchange = cueSel.onchange = () => {
    applyReharm();
    changed();
  };
  earBox.onchange = () => {
    if (!earBox.checked) surprise = false;
    revealed = !earBox.checked || player.status === 'stopped';
    if (player.status === 'stopped') showIdle();
    else sheet.setMasked(earBox.checked);
    changed();
  };
  playBtn.onclick = () => {
    if (player.status !== 'stopped') return player.stop();
    revealed = !earBox.checked;
    overlayOpen = false;
    if (earBox.checked) {
      sheet.setMasked(true);
      sheet.applyMask(null);
      showStrip(null, null);
      showHelpers(0, null);
      showSetupLabels();
    }
    void player.play();
  };
  $('libBtn').onclick = () =>
    openReference({
      player,
      practice: (id, key) => applySetup({ ...currentSetup(), chart: id, key, style: getProgression(id)?.styles[0] ?? style, tempo: getProgression(id)?.tempo ?? Number(tempo.value) }),
    });

  // ---------- MIDI input ----------

  const midi = new MidiInput();
  /** Notes per class in the chorus being played, and the summary of the last one. */
  let counts = { chord: 0, tension: 0, avoid: 0, outside: 0 };
  let countsChorus = -1;
  let playing: { chorus: number; countIn: boolean } | null = null;

  function classify(m: number): PlayedClass {
    if (earHidden()) return 'neutral';
    return keys.marks.get(m % 12)?.role ?? 'outside';
  }
  function showPlayed() {
    keys.played(new Map([...midi.held].map((m) => [m, classify(m)])));
  }
  function showStats(chorus: number) {
    const total = counts.chord + counts.tension + counts.avoid + counts.outside;
    if (!total || earHidden()) return;
    const pct = (n: number) => Math.round((n / total) * 100);
    $('midiStats').innerHTML = `chorus ${chorus + 1}: <b class="c">${pct(counts.chord)}% chord</b> · <b class="t">${pct(counts.tension)}% tension</b> · <b class="o">${pct(counts.outside + counts.avoid)}% out</b> <small>(${total})</small>`;
  }
  midi.onChange = showPlayed;
  midi.onNoteOn = (m) => {
    if (!playing || playing.countIn) return;
    const cls = classify(m);
    if (cls !== 'neutral') counts[cls]++;
  };
  midi.onDevices = (names) => {
    $('midiBtn').title = names.length ? `MIDI: ${names.join(', ')}` : 'MIDI: no keyboard connected';
    $('midiBtn').textContent = prefs.midi ? (names.length ? 'MIDI ●' : 'MIDI ○') : 'MIDI';
  };
  /** Called on every position: closes the chorus's stats when a new one starts. */
  function midiPosition(p: Position | null) {
    if (!p) {
      if (playing && countsChorus >= 0) showStats(countsChorus);
      playing = null;
      countsChorus = -1;
      counts = { chord: 0, tension: 0, avoid: 0, outside: 0 };
      return;
    }
    playing = { chorus: p.chorus, countIn: p.countIn };
    if (p.countIn) return;
    if (p.chorus !== countsChorus) {
      if (countsChorus >= 0) showStats(countsChorus);
      countsChorus = p.chorus;
      counts = { chord: 0, tension: 0, avoid: 0, outside: 0 };
    }
  }
  async function setMidi(on: boolean) {
    prefs.midi = on;
    savePrefs(prefs);
    $('midiBtn').classList.toggle('midi-on', on);
    $('midiBtn').classList.toggle('off', !on);
    if (!on) {
      midi.stop();
      $('midiStats').textContent = '';
      return;
    }
    const err = await midi.start();
    if (err) {
      $('status').textContent = err;
      prefs.midi = false;
      savePrefs(prefs);
      $('midiBtn').classList.remove('midi-on');
      $('midiBtn').classList.add('off');
    }
  }
  $('midiBtn').onclick = () => void setMidi(!prefs.midi);

  // ---------- Layout and view toggles ----------

  /** Docked setup when stopped (unless hidden); shelved while playing, opened over the stage on demand. */
  function layout() {
    const playing = player.status !== 'stopped';
    practiceEl.classList.toggle('playing', playing);
    practiceEl.classList.toggle('setup-hidden', playing ? !overlayOpen : prefs.panelHidden);
    practiceEl.classList.toggle('setup-overlay', playing && overlayOpen);
    $('panelBtn').classList.toggle('on', playing ? overlayOpen : !prefs.panelHidden);
  }
  $('panelBtn').onclick = () => {
    if (player.status !== 'stopped') overlayOpen = !overlayOpen;
    else {
      prefs.panelHidden = !prefs.panelHidden;
      savePrefs(prefs);
    }
    layout();
  };
  // Tapping the stage closes the setup opened over it.
  root.querySelector('.stage')!.addEventListener('click', () => {
    if (overlayOpen) {
      overlayOpen = false;
      layout();
    }
  });

  function applyPrefs() {
    $('sheet').classList.toggle('no-scales', !prefs.showScales);
    sheet.showScales = prefs.showScales;
    keys.setVisible(prefs.showKeys);
    $('ideas').hidden = !prefs.showIdeas;
    $('scalesBtn').classList.toggle('off', !prefs.showScales);
    $('keysBtn').classList.toggle('off', !prefs.showKeys);
    $('ideasBtn').classList.toggle('off', !prefs.showIdeas);
    savePrefs(prefs);
    layout();
  }
  const toggle = (k: 'showScales' | 'showKeys' | 'showIdeas') => () => {
    prefs[k] = !prefs[k];
    if (k === 'showIdeas' && !prefs.showIdeas) kb = { level: 'chord', index: 0 };
    applyPrefs();
    if (k === 'showIdeas' && player.chart) showHelpers(at.bar, at.cc);
  };
  $('scalesBtn').onclick = toggle('showScales');
  $('keysBtn').onclick = toggle('showKeys');
  $('ideasBtn').onclick = toggle('showIdeas');

  applyPrefs();
  renderPins();
  if (prefs.midi) void setMidi(true);
  else $('midiBtn').classList.add('off');
  applySetup(loadLast() ?? { chart: PROGRESSIONS[0]!.id });
}
