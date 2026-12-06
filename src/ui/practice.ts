import { PROGRESSIONS } from '../content/library';
import { STYLE_IDS, type StyleId } from '../content/styles';
import { isBuilt } from '../engine/styles';
import { scaleFor } from '../engine/harmony';
import { Player, type Position } from '../engine/player';
import type { Part } from '../engine/types';
import { KEY_TONICS, keyName, parseKey } from '../theory/keys';
import { noteName } from '../theory/notes';

/** Temporary Phase 4 screen: pick a chart, play it, see the current chord. Replaced by the live view in Phase 5. */
export function mountPractice(root: HTMLElement): void {
  const player = new Player();
  document.addEventListener('visibilitychange', () => player.handleVisibility());

  root.innerHTML = `
    <main class="practice">
      <section class="now">
        <div class="meta"><span id="pos">–</span><span id="status"></span></div>
        <div class="chord" id="chord">–</div>
        <div class="scale" id="scale"></div>
        <div class="next">next <b id="next">–</b></div>
        <div class="beats" id="beats"></div>
      </section>
      <section class="controls">
        <label>Progression <select id="chart"></select></label>
        <label>Style <select id="style"></select></label>
        <label>Key <select id="key"></select></label>
        <label>Tempo <span id="tempoVal"></span><input id="tempo" type="range" min="40" max="320" step="2"></label>
        <label>Drums <input data-part="drums" type="range" min="0" max="1" step="0.01"></label>
        <label>Bass <input data-part="bass" type="range" min="0" max="1" step="0.01"></label>
        <label>Harmony <input data-part="harmony" type="range" min="0" max="1" step="0.01"></label>
        <button id="play" class="play">Play</button>
      </section>
    </main>`;

  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const chartSel = $<HTMLSelectElement>('chart');
  const styleSel = $<HTMLSelectElement>('style');
  const keySel = $<HTMLSelectElement>('key');
  const tempo = $<HTMLInputElement>('tempo');
  const playBtn = $<HTMLButtonElement>('play');

  chartSel.innerHTML = PROGRESSIONS.map((c) => `<option value="${c.id}">${c.title}</option>`).join('');

  const chartById = (id: string) => PROGRESSIONS.find((c) => c.id === id)!;

  function loadChart(id: string) {
    const chart = chartById(id);
    player.setChart(chart);
    const label = (s: StyleId) => `${s}${isBuilt(s) ? '' : ' (basic)'}`;
    const others = STYLE_IDS.filter((s) => !chart.styles.includes(s));
    styleSel.innerHTML =
      chart.styles.map((s) => `<option value="${s}">${label(s)}</option>`).join('') +
      `<option disabled>──────</option>` +
      others.map((s) => `<option value="${s}">${label(s)}</option>`).join('');
    void player.setStyle(chart.styles[0]!);
    keySel.innerHTML = KEY_TONICS[chart.key.mode]
      .map((t) => {
        const k = keyName({ tonic: parseKey(t).tonic, mode: chart.key.mode }, true);
        return `<option value="${t}">${k}</option>`;
      })
      .join('');
    keySel.value = KEY_TONICS[chart.key.mode].find((t) => parseKey(t).tonic.letter === chart.key.tonic.letter && parseKey(t).tonic.acc === chart.key.tonic.acc) ?? KEY_TONICS[chart.key.mode][0]!;
    setTempo(chart.tempo);
    showIdle();
  }

  function setTempo(v: number) {
    tempo.value = String(v);
    player.tempo = v;
    $('tempoVal').textContent = `${v}`;
  }

  function showIdle() {
    const chart = player.chart!;
    const first = chart.bars[0]!.chords[0]!;
    $('chord').textContent = first.symbol;
    $('scale').textContent = scaleName(first);
    $('next').textContent = chart.bars[1]?.chords[0]?.symbol ?? '';
    $('pos').textContent = `${keyName(chart.key, true)} · ${chart.bars.length} bars · ${chart.time.beats}/${chart.time.unit}`;
    $('beats').innerHTML = '';
  }

  function scaleName(cc: Position['chord']): string {
    if (!cc?.chord) return '';
    const s = scaleFor(cc, player.chart!.key);
    return s ? `${noteName(cc.chord.root, true)} ${s.name}` : '';
  }

  player.onPosition = (p) => {
    $('chord').textContent = p.countIn ? `${p.beat + 1}` : (p.chord?.symbol ?? '');
    $('scale').textContent = p.countIn ? 'count-in' : scaleName(p.chord);
    $('next').textContent = p.next?.symbol ?? '';
    $('pos').textContent = p.countIn ? 'count-in' : `chorus ${p.chorus + 1} · bar ${p.bar + 1}/${p.chart.bars.length} · ${keyName(p.chart.key, true)}`;
    $('beats').innerHTML = Array.from({ length: p.chart.time.beats }, (_, i) => `<i class="${i === p.beat ? 'on' : ''}"></i>`).join('');
  };
  player.onStatus = (s, detail) => {
    playBtn.textContent = s === 'stopped' ? 'Play' : s === 'loading' ? 'Loading…' : 'Stop';
    playBtn.classList.toggle('active', s !== 'stopped');
    $('status').textContent = detail ?? '';
    if (s === 'stopped') showIdle();
  };

  chartSel.onchange = () => {
    player.stop();
    loadChart(chartSel.value);
  };
  styleSel.onchange = () => void player.setStyle(styleSel.value as StyleId);
  keySel.onchange = () => {
    const chart = chartById(chartSel.value);
    player.setKey({ tonic: parseKey(keySel.value).tonic, mode: chart.key.mode });
    if (player.status === 'stopped') showIdle();
  };
  tempo.oninput = () => setTempo(Number(tempo.value));
  root.querySelectorAll<HTMLInputElement>('input[data-part]').forEach((input) => {
    const part = input.dataset.part as Part;
    input.value = String(player.getVolume(part));
    input.oninput = () => player.setVolume(part, Number(input.value));
  });
  playBtn.onclick = () => (player.status === 'stopped' ? void player.play() : player.stop());

  loadChart(PROGRESSIONS[0]!.id);
}
