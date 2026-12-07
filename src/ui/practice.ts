import type { Chart, ChartChord } from '../content/chart';
import { PROGRESSIONS, getProgression, progressionGroups } from '../content/library';
import { STYLE_INFO, styleName, type StyleId } from '../content/styles';
import { scaleFor } from '../engine/harmony';
import { IdeasEngine, ideaName, type Ideas, type ScaleIdea } from '../engine/ideas';
import { KEY_STEPS, NO_KEY_PLAN, parseKeyList, type KeyStep } from '../engine/keyPlan';
import { Player, type Position } from '../engine/player';
import type { Part } from '../engine/types';
import { KEY_TONICS, keyName, parseKey, type Key } from '../theory/keys';
import { noteName, pitchClass } from '../theory/notes';
import { KeyStrip } from './keyStrip';
import { LeadSheet, prettySymbol } from './leadSheet';
import { openPicker } from './picker';
import { openReference } from './reference';
import { MAX_PINS, loadLast, loadPins, loadPrefs, saveLast, savePins, savePrefs, type Setup } from './setups';

type Level = 'chord' | 'section' | 'form';
const PARTS: Part[] = ['drums', 'bass', 'harmony'];

/** Practice screen: lead sheet with status strip, optional scale ideas and keyboard, controls panel with pins. */
export function mountPractice(root: HTMLElement): void {
  const player = new Player();
  const ideasEngine = new IdeasEngine();
  const prefs = loadPrefs();
  document.addEventListener('visibilitychange', () => player.handleVisibility());

  root.innerHTML = `
    <main class="practice">
      <section class="stage">
        <header class="strip">
          <div class="now-chord"><b id="chord">–</b> <span id="scale"></span></div>
          <div class="next">next <b id="next">–</b></div>
          <div class="pos" id="pos">–</div>
          <div class="beats" id="beats"></div>
          <div class="keychange" id="keychange"></div>
          <div class="status" id="status"></div>
          <button id="libBtn" class="ghost" title="Scales, chords, progressions and licks">Library</button>
          <button id="ideasBtn" class="ghost" title="Scale ideas">Ideas</button>
          <button id="scalesBtn" class="ghost" title="Scale names on the sheet">Scales</button>
          <button id="keysBtn" class="ghost" title="Keyboard">Keys</button>
          <button id="panelBtn" class="ghost" title="Show or hide controls">☰</button>
        </header>
        <div class="ideas" id="ideas"></div>
        <div class="sheet" id="sheet"></div>
        <div class="keys" id="keys"></div>
      </section>
      <section class="controls" id="controls">
        <div class="pins" id="pins"></div>
        <label>Progression <button id="chartBtn" class="pick"></button></label>
        <label>Style <button id="styleBtn" class="pick"></button></label>
        <label>Key <select id="key"></select></label>
        <label>Change key
          <select id="every">
            <option value="0">Never</option>
            <option value="1">After every chorus</option>
            <option value="2">Every 2 choruses</option>
            <option value="4">Every 4 choruses</option>
            <option value="n">Every … choruses</option>
          </select>
          <input id="everyN" type="number" min="1" max="99" value="3" hidden>
        </label>
        <label id="stepRow" hidden>Move by
          <select id="step">${KEY_STEPS.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}</select>
          <input id="customKeys" type="text" placeholder="Keys, e.g. C Eb Gb A" hidden>
        </label>
        <label>Tempo <span id="tempoVal"></span><input id="tempo" type="range" min="40" max="320" step="2"></label>
        ${PARTS.map((p) => `<label>${p[0]!.toUpperCase() + p.slice(1)} <input data-part="${p}" type="range" min="0" max="1" step="0.01"></label>`).join('')}
      </section>
      <button id="play" class="play">Play</button>
    </main>`;

  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const keySel = $<HTMLSelectElement>('key');
  const tempo = $<HTMLInputElement>('tempo');
  const everySel = $<HTMLSelectElement>('every');
  const everyN = $<HTMLInputElement>('everyN');
  const stepSel = $<HTMLSelectElement>('step');
  const customKeys = $<HTMLInputElement>('customKeys');
  const playBtn = $<HTMLButtonElement>('play');
  const volumeInputs = [...root.querySelectorAll<HTMLInputElement>('input[data-part]')];
  const sheet = new LeadSheet($('sheet'));
  const keys = new KeyStrip($('keys'));

  let chart: Chart = PROGRESSIONS[0]!;
  let style: StyleId = chart.styles[0]!;
  let ideas: Ideas | null = null;
  let kb: { level: Level; index: number } = { level: 'chord', index: 0 };
  let at: { bar: number; cc: ChartChord | null } = { bar: 0, cc: null };

  // ---------- Setup ----------

  function currentSetup(): Setup {
    return {
      chart: chart.id,
      style,
      key: keySel.value,
      tempo: Number(tempo.value),
      every: everySel.value,
      everyN: Number(everyN.value) || 3,
      step: stepSel.value as KeyStep,
      customKeys: customKeys.value,
      volumes: { drums: player.getVolume('drums'), bass: player.getVolume('bass'), harmony: player.getVolume('harmony') },
    };
  }

  function applySetup(s: Partial<Setup> & { chart: string }) {
    player.stop();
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
    for (const input of volumeInputs) {
      const part = input.dataset.part as Part;
      const v = s.volumes?.[part] ?? player.getVolume(part);
      player.setVolume(part, v);
      input.value = String(v);
    }
    $('chartBtn').textContent = chart.title;
    applyKeyPlan();
    showIdle();
    changed();
  }

  function setStyle(id: StyleId) {
    style = id;
    void player.setStyle(id);
    $('styleBtn').textContent = styleName(id);
  }

  function setTempo(v: number) {
    tempo.value = String(v);
    player.tempo = v;
    $('tempoVal').textContent = `${v}`;
  }

  function applyKeyPlan() {
    const n = everySel.value === 'n' ? Math.max(1, Number(everyN.value) || 1) : Number(everySel.value);
    everyN.hidden = everySel.value !== 'n';
    $('stepRow').hidden = n === 0;
    const step = stepSel.value as KeyStep;
    customKeys.hidden = step !== 'custom';
    const { keys: custom, bad } = parseKeyList(customKeys.value, chart.key.mode);
    customKeys.classList.toggle('invalid', bad.length > 0);
    player.setKeyPlan(n === 0 ? NO_KEY_PLAN : { every: n, step, custom });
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
                 <small>${styleName(p.style)} · ${p.key} · ${p.tempo}${p.every !== '0' ? ' · keys ↻' : ''}</small></button>
                 <button class="pin-del" data-i="${i}" aria-label="Unpin">✕</button></div>`
            : '',
        )
        .join('') + (used < MAX_PINS ? `<button class="pin-add">📌 Pin this setup (${used}/${MAX_PINS})</button>` : '');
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
    ideas = prefs.showIdeas ? ideasEngine.ideas(c, bar, cc) : null;
    // The keyboard shows the chosen idea; the chord's own scale when none is chosen.
    const picked = kb.level === 'chord' && kb.index === 0 ? undefined : pickedIdea();
    keys.update(cc, c.key, picked);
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

  function showIdle() {
    const c = player.chart;
    if (!c) return;
    sheet.render(c);
    sheet.update(null);
    const first = c.bars[0]!.chords[0]!;
    showStrip(first, c.bars[1]?.chords[0] ?? null);
    showHelpers(0, first);
    $('pos').textContent = `${keyName(c.key, true)} · ${c.time.beats}/${c.time.unit} · ${c.bars.length} bars`;
    $('beats').innerHTML = '';
    $('keychange').textContent = '';
  }

  function showKeyChange(p: Position) {
    const el = $('keychange');
    if (!p.nextKey || p.keyChangeIn === null) {
      el.textContent = '';
      el.className = 'keychange';
      return;
    }
    const k = keyName(p.nextKey, true);
    el.textContent = p.keyChangeIn === 1 ? `→ ${k} next chorus` : `→ ${k} in ${p.keyChangeIn} choruses`;
    const soon = p.keyChangeIn === 1 && !p.countIn && p.bar >= p.chart.bars.length - 2;
    el.className = `keychange${p.keyChangeIn === 1 ? ' next' : ''}${soon ? ' soon' : ''}`;
  }

  function syncKeySelect(key: Key) {
    const t = KEY_TONICS[key.mode].find((x) => pitchClass(parseKey(x).tonic) === pitchClass(key.tonic));
    if (t && keySel.value !== t) keySel.value = t;
  }

  let lastShown = '';
  player.onPosition = (p) => {
    if (sheet.rendered !== p.chart) sheet.render(p.chart);
    sheet.update(p);
    if (p.countIn) {
      $('chord').textContent = `${p.beat + 1}`;
      $('scale').textContent = 'count-in';
      $('next').textContent = p.next ? prettySymbol(p.next.symbol) : '–';
    } else {
      showStrip(p.chord, p.next);
      // Helpers only need refreshing when the chord (or key) changes.
      const sig = `${p.bar}|${p.chord?.symbol}|${keyName(p.chart.key)}`;
      if (sig !== lastShown) {
        lastShown = sig;
        showHelpers(p.bar, p.chord);
      }
    }
    $('pos').textContent = p.countIn ? '' : `${keyName(p.chart.key, true)} · chorus ${p.chorus + 1} · bar ${p.bar + 1}`;
    $('beats').innerHTML = Array.from({ length: p.chart.time.beats }, (_, i) => `<i class="${i === p.beat ? 'on' : ''}"></i>`).join('');
    showKeyChange(p);
    syncKeySelect(p.chart.key);
  };
  player.onStatus = (s, detail) => {
    playBtn.textContent = s === 'stopped' ? 'Play' : s === 'loading' ? 'Loading…' : 'Stop';
    playBtn.classList.toggle('active', s !== 'stopped');
    $('status').textContent = detail ?? '';
    if (s === 'stopped') {
      lastShown = '';
      showIdle();
    }
  };

  // ---------- Controls ----------

  $('chartBtn').onclick = () =>
    openPicker(
      'Progression',
      progressionGroups().map((g) => ({
        name: g.name,
        items: g.charts.map((c) => ({ id: c.id, label: c.title, sub: `${keyName(c.key, true)} · ${c.time.beats}/${c.time.unit} · ${c.bars.length} bars` })),
      })),
      chart.id,
      (id) => applySetup({ chart: id }),
    );

  $('styleBtn').onclick = () => {
    const groups = [...new Set(STYLE_INFO.map((s) => s.group))];
    openPicker(
      'Style',
      [
        { name: `Suggested for ${chart.title}`, items: chart.styles.map((id) => ({ id, label: styleName(id) })) },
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
  $('libBtn').onclick = () =>
    openReference({
      player,
      practice: (id, key) => applySetup({ ...currentSetup(), chart: id, key, style: getProgression(id)?.styles[0] ?? style, tempo: getProgression(id)?.tempo ?? Number(tempo.value) }),
    });
  playBtn.onclick = () => (player.status === 'stopped' ? void player.play() : player.stop());

  // ---------- View toggles ----------

  const practiceEl = root.querySelector<HTMLElement>('.practice')!;
  function applyPrefs() {
    practiceEl.classList.toggle('panel-hidden', prefs.panelHidden);
    $('sheet').classList.toggle('no-scales', !prefs.showScales);
    sheet.showScales = prefs.showScales;
    keys.setVisible(prefs.showKeys);
    $('ideas').hidden = !prefs.showIdeas;
    $('scalesBtn').classList.toggle('off', !prefs.showScales);
    $('keysBtn').classList.toggle('off', !prefs.showKeys);
    $('ideasBtn').classList.toggle('off', !prefs.showIdeas);
    savePrefs(prefs);
  }
  const toggle = (k: keyof typeof prefs) => () => {
    prefs[k] = !prefs[k];
    if (k === 'showIdeas' && !prefs.showIdeas) kb = { level: 'chord', index: 0 };
    applyPrefs();
    if (k === 'showIdeas' && player.chart) showHelpers(at.bar, at.cc);
  };
  $('panelBtn').onclick = toggle('panelHidden');
  $('scalesBtn').onclick = toggle('showScales');
  $('keysBtn').onclick = toggle('showKeys');
  $('ideasBtn').onclick = toggle('showIdeas');

  applyPrefs();
  renderPins();
  applySetup(loadLast() ?? { chart: PROGRESSIONS[0]!.id });
}
