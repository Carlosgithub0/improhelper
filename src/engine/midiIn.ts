/**
 * Notes from a MIDI keyboard (Web MIDI; on Android, Chrome with a USB or Bluetooth piano).
 * Listens to every connected input, including ones plugged in later.
 */
export class MidiInput {
  private access?: MIDIAccess;
  /** Keys held down right now. */
  readonly held = new Set<number>();
  onNoteOn?: (midi: number, velocity: number) => void;
  /** Held keys changed. */
  onChange?: () => void;
  /** Connected inputs changed (names). */
  onDevices?: (names: string[]) => void;

  static get supported(): boolean {
    return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
  }

  /** Ask for access and start listening; returns an error message, or null on success. */
  async start(): Promise<string | null> {
    if (!MidiInput.supported) return 'This browser has no MIDI support (use Chrome).';
    try {
      this.access ??= await navigator.requestMIDIAccess();
    } catch {
      return 'MIDI permission was refused.';
    }
    this.access.onstatechange = () => this.attach();
    this.attach();
    return null;
  }

  stop(): void {
    if (this.access) {
      this.access.onstatechange = null;
      for (const input of this.access.inputs.values()) input.onmidimessage = null;
    }
    this.held.clear();
    this.onChange?.();
    this.onDevices?.([]);
  }

  private attach(): void {
    const names: string[] = [];
    for (const input of this.access!.inputs.values()) {
      if (input.state !== 'connected') continue;
      input.onmidimessage = (e) => this.message(e.data);
      names.push(input.name ?? 'MIDI input');
    }
    this.onDevices?.(names);
  }

  private message(data: Uint8Array | null): void {
    if (!data || data.length < 3) return;
    const kind = data[0]! & 0xf0;
    const note = data[1]!;
    const vel = data[2]!;
    if (kind === 0x90 && vel > 0) {
      this.held.add(note);
      this.onNoteOn?.(note, vel / 127);
      this.onChange?.();
    } else if (kind === 0x80 || (kind === 0x90 && vel === 0)) {
      if (this.held.delete(note)) this.onChange?.();
    }
  }
}
