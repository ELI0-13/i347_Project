import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import { CustomSongStore } from '../systems/CustomSongStore';
import {
  attachPhaserSafeKeyboard,
  createOverlayHost,
  HTML_OVERLAY_FONT,
  styleOverlayButton,
  styleOverlayTextInput,
} from '../utils/HtmlOverlayForm';

const FONT = HTML_OVERLAY_FONT;

export interface MenuImportSongPanelCallbacks {
  onBack: () => void;
  onImported: () => void;
}

export class MenuImportSongPanel {
  private scene: Phaser.Scene;
  private callbacks: MenuImportSongPanelCallbacks;
  private container!: Phaser.GameObjects.Container;
  private statusText!: Phaser.GameObjects.Text;
  private jsonPreview!: Phaser.GameObjects.Text;
  private fileLabel!: Phaser.GameObjects.Text;
  private listText!: Phaser.GameObjects.Text;
  private active = false;
  private pendingFile: File | null = null;
  private importing = false;

  private fileInput!: HTMLInputElement;
  private bpmInput!: HTMLInputElement;
  private importBtn!: HTMLButtonElement;
  private htmlHost!: HTMLDivElement;
  private detachKeyboard?: () => void;

  constructor(scene: Phaser.Scene, callbacks: MenuImportSongPanelCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  show(): void {
    this.active = true;
    this.pendingFile = null;
    this.build();
    this.bindKeys();
    this.refreshList();
    this.setStatus('Pick a FLAC, WAV, or MP3 file and enter the track BPM.');
  }

  hide(): void {
    this.active = false;
    this.unbindKeys();
    this.detachKeyboard?.();
    this.detachKeyboard = undefined;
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
    if (!this.active || this.importing) return;
    this.callbacks.onBack();
  };

  private build(): void {
    this.container = this.scene.add.container(0, 0).setDepth(150);

    this.container.add(
      this.scene.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.82),
    );

    const panel = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    panel.add(
      this.scene.add
        .rectangle(0, 0, 520, 400, 0x12121c, 0.98)
        .setStrokeStyle(2, COLORS.neonCyan, 0.55),
    );

    panel.add(
      this.scene.add
        .text(0, -168, 'IMPORT MUSIC', {
          fontFamily: FONT,
          fontSize: '22px',
          color: '#ff006e',
          fontStyle: 'bold',
        })
        .setOrigin(0.5),
    );

    panel.add(
      this.scene.add
        .text(0, -138, 'Saved in browser · pick in SURVIVE · random in ROGUE', {
          fontFamily: FONT,
          fontSize: '11px',
          color: '#666677',
        })
        .setOrigin(0.5),
    );

    this.fileLabel = this.scene.add
      .text(0, -98, 'No file selected', {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#888899',
        align: 'center',
        wordWrap: { width: 460 },
      })
      .setOrigin(0.5);
    panel.add(this.fileLabel);

    this.statusText = this.scene.add
      .text(0, 52, '', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#00f5d4',
        align: 'center',
        wordWrap: { width: 460 },
      })
      .setOrigin(0.5);
    panel.add(this.statusText);

    this.jsonPreview = this.scene.add
      .text(0, 108, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#555566',
        align: 'left',
        wordWrap: { width: 460 },
      })
      .setOrigin(0.5, 0);
    panel.add(this.jsonPreview);

    this.listText = this.scene.add
      .text(0, 168, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#777788',
        align: 'left',
        wordWrap: { width: 460 },
      })
      .setOrigin(0.5, 0);
    panel.add(this.listText);

    panel.add(
      this.scene.add
        .text(0, 188, 'ESC — BACK', {
          fontFamily: FONT,
          fontSize: '10px',
          color: '#444455',
        })
        .setOrigin(0.5),
    );

    this.container.add(panel);
    this.buildHtmlControls();
  }

  private buildHtmlControls(): void {
    const { host, scale } = createOverlayHost(this.scene, -20);
    this.htmlHost = host;
    const { scaleX, scaleY } = scale;

    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.gap = `${8 * scaleX}px`;
    row.style.alignItems = 'center';

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.flac,.wav,.mp3,audio/flac,audio/wav,audio/mpeg,audio/mp3';
    this.fileInput.style.display = 'none';
    this.fileInput.addEventListener('change', () => this.onFilePicked());

    const pickBtn = document.createElement('button');
    pickBtn.textContent = 'Choose file…';
    styleOverlayButton(pickBtn, scaleX, scaleY);
    pickBtn.addEventListener('click', () => this.fileInput.click());

    const bpmWrap = document.createElement('label');
    bpmWrap.style.display = 'flex';
    bpmWrap.style.alignItems = 'center';
    bpmWrap.style.gap = `${6 * scaleX}px`;
    bpmWrap.style.color = '#888899';
    bpmWrap.style.fontFamily = FONT;
    bpmWrap.style.fontSize = `${12 * scaleY}px`;

    const bpmLabel = document.createElement('span');
    bpmLabel.textContent = 'BPM';

    this.bpmInput = document.createElement('input');
    this.bpmInput.type = 'number';
    this.bpmInput.min = '40';
    this.bpmInput.max = '200';
    this.bpmInput.placeholder = '120';
    this.bpmInput.value = '120';
    styleOverlayTextInput(this.bpmInput, scaleX, scaleY, 72);

    bpmWrap.append(bpmLabel, this.bpmInput);

    this.importBtn = document.createElement('button');
    this.importBtn.textContent = 'Import';
    styleOverlayButton(this.importBtn, scaleX, scaleY, true);
    this.importBtn.addEventListener('click', () => void this.runImport());

    this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, this.bpmInput);

    row.append(pickBtn, bpmWrap, this.importBtn);
    host.append(this.fileInput, row);
  }

  private onFilePicked(): void {
    const file = this.fileInput.files?.[0] ?? null;
    this.pendingFile = file;
    this.fileLabel.setText(file ? file.name : 'No file selected');
    this.jsonPreview.setText('');
    if (file) {
      this.setStatus(`Selected: ${file.name}. Enter BPM and click Import.`);
    }
  }

  private async runImport(): Promise<void> {
    if (this.importing) return;
    if (!this.pendingFile) {
      this.setStatus('Choose a music file first.', true);
      return;
    }

    const bpm = Number(this.bpmInput.value);
    if (!Number.isFinite(bpm) || bpm < 40 || bpm > 200) {
      this.setStatus('Enter a BPM between 40 and 200.', true);
      return;
    }

    this.importing = true;
    this.importBtn.disabled = true;
    this.setStatus('Importing…');

    try {
      const result = await CustomSongStore.importFile(this.scene, this.pendingFile, bpm);
      this.jsonPreview.setText(result.json);
      this.setStatus(`Imported "${result.song.name}" — open SURVIVE to play it (★ in list).`);
      this.pendingFile = null;
      this.fileInput.value = '';
      this.fileLabel.setText('No file selected');
      this.refreshList();
      this.callbacks.onImported();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import failed.';
      this.setStatus(msg, true);
    } finally {
      this.importing = false;
      this.importBtn.disabled = false;
    }
  }

  private refreshList(): void {
    const custom = CustomSongStore.getCustomSongs();
    if (custom.length === 0) {
      this.listText.setText('Imported tracks: (none yet)');
      return;
    }
    const lines = custom.map((s) => `• ${s.name} — ${s.bpm} BPM`);
    this.listText.setText(`Imported tracks (★ in SURVIVE menu):\n${lines.join('\n')}`);
  }

  private setStatus(message: string, isError = false): void {
    this.statusText.setText(message);
    this.statusText.setColor(isError ? '#ff3355' : '#00f5d4');
  }
}
