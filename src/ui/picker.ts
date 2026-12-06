export interface PickerItem {
  readonly id: string;
  readonly label: string;
  readonly sub?: string;
}

export interface PickerSection {
  readonly name: string;
  readonly items: readonly PickerItem[];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Full-screen grouped chooser: sections of large tiles, tap one to pick. */
export function openPicker(title: string, sections: readonly PickerSection[], selected: string, onPick: (id: string) => void): void {
  const overlay = document.createElement('div');
  overlay.className = 'picker';
  overlay.innerHTML = `
    <div class="picker-panel" role="dialog" aria-label="${esc(title)}">
      <header><h2>${esc(title)}</h2><button class="ghost close" aria-label="Close">✕</button></header>
      <div class="picker-body">
        ${sections
          .filter((s) => s.items.length)
          .map(
            (s) => `<section><h3>${esc(s.name)}</h3><div class="tiles">${s.items
              .map(
                (i) => `<button class="tile${i.id === selected ? ' sel' : ''}" data-id="${esc(i.id)}">
                  <span>${esc(i.label)}</span>${i.sub ? `<small>${esc(i.sub)}</small>` : ''}</button>`,
              )
              .join('')}</div></section>`,
          )
          .join('')}
      </div>
    </div>`;
  const close = () => overlay.remove();
  overlay.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const tile = t.closest<HTMLElement>('.tile');
    if (tile) {
      close();
      onPick(tile.dataset.id!);
    } else if (t === overlay || t.closest('.close')) close();
  });
  document.body.appendChild(overlay);
  overlay.querySelector<HTMLElement>('.tile.sel')?.scrollIntoView({ block: 'center' });
}
