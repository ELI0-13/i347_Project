import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import { CustomSongStore } from '../systems/CustomSongStore';
import { SongRegistry } from '../systems/SongRegistry';
import {
  attachPhaserSafeKeyboard,
  createOverlayHost,
  HTML_OVERLAY_FONT,
  styleOverlayButton,
  styleOverlayTextInput,
} from '../utils/HtmlOverlayForm';

export interface MenuEditSongPanelCallbacks {
  onBack: () => void;
  onSaved: () => void;
}

export class MenuEditSongPanel {
  private scene: Phaser.Scene;
  private callbacks: MenuEditSongPanelCallbacks;
  private songId: string;
  private container!: Phaser.GameObjects.Container;
  private statusText!: Phaser.GameObjects.Text;
  private active = false;
  private saving = false;

  private nameInput!: HTMLInputElement;
  private bpmInput!: HTMLInputElement;
  private saveBtn!: HTMLButtonElement;
  private htmlHost!: HTMLDivElement;
  private detachKeyboard: Array<() => void> = [];

  constructor(
    scene: Phaser.Scene,
    songId: string,
    callbacks: MenuEditSongPanelCallbacks,
  ) {
    this.scene = scene;
    this.songId = songId;
    this.callbacks = callbacks;
  }

  show(): void {
    this.active = true;
    this.build();
    this.bindKeys();
    this.setStatus('Update the track name and BPM, then save.');
    window.setTimeout(() => {
      this.nameInput?.focus();
      this.nameInput?.select();
    }, 0);
  }

  hide(): void {
    this.active = false;
    this.unbindKeys();
    for (const detach of this.detachKeyboard) detach();
    this.detachKeyboard = [];
    this.container?.destroy(true);
    this.htmlHost?.remove();
  }

  goBack(): void {
    this.onEscape();
  }

  private bindKeys(): void {
    const kb = this.scene.input.keyboard!;
    kb.on('keydown-ESC', this.onEscape);
  }

  private unbindKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    kb.off('keydown-ESC', this.onEscape);
  }

  private readonly onEscape = () => {
    if (!this.active || this.saving) return;
    this.callbacks.onBack();
  };

  private build(): void {
    const song = SongRegistry.get(this.songId);

    this.container = this.scene.add.container(0, 0).setDepth(150);
    this.container.add(
      this.scene.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.82),
    );

    const panel = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    panel.add(
      this.scene.add
        .rectangle(0, 0, 480, 280, 0x12121c, 0.98)
        .setStrokeStyle(2, COLORS.neonCyan, 0.55),
    );

    panel.add(
      this.scene.add
        .text(0, -100, 'EDIT IMPORT', {
          fontFamily: HTML_OVERLAY_FONT,
          fontSize: '22px',
          color: '#ff006e',
          fontStyle: 'bold',
        })
        .setOrigin(0.5),
    );

    panel.add(
      this.scene.add
        .text(0, -72, song.name, {
          fontFamily: HTML_OVERLAY_FONT,
          fontSize: '11px',
          color: '#666677',
          align: 'center',
          wordWrap: { width: 420 },
        })
        .setOrigin(0.5),
    );

    this.statusText = this.scene.add
      .text(0, 88, '', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '11px',
        color: '#00f5d4',
        align: 'center',
        wordWrap: { width: 420 },
      })
      .setOrigin(0.5);
    panel.add(this.statusText);

    panel.add(
      this.scene.add
        .text(0, 112, 'ESC — CANCEL', {
          fontFamily: HTML_OVERLAY_FONT,
          fontSize: '10px',
          color: '#444455',
        })
        .setOrigin(0.5),
    );

    this.container.add(panel);
    this.buildHtmlControls(song.name, song.bpm);
  }

  private buildHtmlControls(initialName: string, initialBpm: number): void {
    const { host, scale } = createOverlayHost(this.scene, -8);
    this.htmlHost = host;

    const nameRow = document.createElement('label');
    nameRow.style.display = 'flex';
    nameRow.style.alignItems = 'center';
    nameRow.style.gap = `${8 * scale.scaleX}px`;
    nameRow.style.color = '#888899';
    nameRow.style.fontFamily = HTML_OVERLAY_FONT;
    nameRow.style.fontSize = `${12 * scale.scaleY}px`;

    const nameLabel = document.createElement('span');
    nameLabel.textContent = 'Name';
    nameLabel.style.width = `${42 * scale.scaleX}px`;

    this.nameInput = document.createElement('input');
    this.nameInput.type = 'text';
    this.nameInput.value = initialName;
    this.nameInput.maxLength = 64;
    this.nameInput.autocomplete = 'off';
    this.nameInput.spellcheck = false;
    styleOverlayTextInput(this.nameInput, scale.scaleX, scale.scaleY, 220);

    nameRow.append(nameLabel, this.nameInput);

    const bpmRow = document.createElement('label');
    bpmRow.style.display = 'flex';
    bpmRow.style.alignItems = 'center';
    bpmRow.style.gap = `${8 * scale.scaleX}px`;
    bpmRow.style.color = '#888899';
    bpmRow.style.fontFamily = HTML_OVERLAY_FONT;
    bpmRow.style.fontSize = `${12 * scale.scaleY}px`;

    const bpmLabel = document.createElement('span');
    bpmLabel.textContent = 'BPM';
    bpmLabel.style.width = `${42 * scale.scaleX}px`;

    this.bpmInput = document.createElement('input');
    this.bpmInput.type = 'number';
    this.bpmInput.min = '40';
    this.bpmInput.max = '200';
    this.bpmInput.value = String(initialBpm);
    styleOverlayTextInput(this.bpmInput, scale.scaleX, scale.scaleY, 72);

    bpmRow.append(bpmLabel, this.bpmInput);

    this.saveBtn = document.createElement('button');
    this.saveBtn.textContent = 'Save changes';
    styleOverlayButton(this.saveBtn, scale.scaleX, scale.scaleY, true);
    this.saveBtn.addEventListener('click', () => void this.runSave());

    this.detachKeyboard.push(attachPhaserSafeKeyboard(this.scene, this.nameInput));
    this.detachKeyboard.push(attachPhaserSafeKeyboard(this.scene, this.bpmInput));

    host.append(nameRow, bpmRow, this.saveBtn);
  }

  private async runSave(): Promise<void> {
    if (this.saving) return;

    const name = this.nameInput.value.trim();
    const bpm = Number(this.bpmInput.value);
    if (!name) {
      this.setStatus('Enter a track name.', true);
      return;
    }
    if (!Number.isFinite(bpm) || bpm < 40 || bpm > 200) {
      this.setStatus('Enter a BPM between 40 and 200.', true);
      return;
    }

    this.saving = true;
    this.saveBtn.disabled = true;
    this.setStatus('Saving…');

    try {
      await CustomSongStore.updateMetadata(this.songId, name, bpm);
      this.callbacks.onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      this.setStatus(msg, true);
      this.saving = false;
      this.saveBtn.disabled = false;
    }
  }

  private setStatus(message: string, isError = false): void {
    this.statusText.setText(message);
    this.statusText.setColor(isError ? '#ff3355' : '#00f5d4');
  }
}
