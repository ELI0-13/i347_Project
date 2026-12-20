import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import {
  banUser,
  canManageAdminRoles,
  deleteLeaderboardEntry,
  grantAccountAdmin,
  lookupAdminUser,
  releaseDisplayName,
  revokeAccountAdmin,
  unbanUser,
  type AdminLeaderboardEntry,
  type AdminUserSummary,
} from '../systems/AdminModerationService';
import {
  attachPhaserSafeKeyboard,
  createOverlayHost,
  HTML_OVERLAY_FONT,
} from '../utils/HtmlOverlayForm';
import { authFieldWidth, overlayActionRow, overlayTextButton } from './AccountAuthForms';
import { labeledField, makeInput, overlayDetailRow } from './AccountFormDom';

export interface MenuAdminPanelCallbacks {
  onClose: () => void;
}

export class MenuAdminPanel {
  private scene: Phaser.Scene;
  private callbacks: MenuAdminPanelCallbacks;
  private container?: Phaser.GameObjects.Container;
  private statusText?: Phaser.GameObjects.Text;
  private titleText?: Phaser.GameObjects.Text;
  private infoText?: Phaser.GameObjects.Text;
  private htmlHost?: HTMLDivElement;
  private detachKeyboard?: () => void;
  private unbindEsc?: () => void;
  private active = false;
  private busy = false;
  private user: AdminUserSummary | null = null;
  private entries: AdminLeaderboardEntry[] = [];
  private lastQuery = '';

  constructor(scene: Phaser.Scene, callbacks: MenuAdminPanelCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  show(): void {
    if (this.active) return;
    this.active = true;
    this.buildChrome();
    this.bindEsc();
    this.render();
  }

  hide(): void {
    this.active = false;
    this.busy = false;
    this.unbindEsc?.();
    this.unbindEsc = undefined;
    this.clearHtml();
    this.container?.destroy(true);
    this.container = undefined;
    this.statusText = undefined;
    this.titleText = undefined;
    this.infoText = undefined;
  }

  isActive(): boolean {
    return this.active;
  }

  close(): void {
    this.callbacks.onClose();
  }

  private bindEsc(): void {
    this.unbindEsc?.();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    };
    window.addEventListener('keydown', onKey, true);
    const kb = this.scene.input.keyboard;
    const onPhaserEsc = () => this.close();
    kb?.on('keydown-ESC', onPhaserEsc);
    this.unbindEsc = () => {
      window.removeEventListener('keydown', onKey, true);
      kb?.off('keydown-ESC', onPhaserEsc);
    };
  }

  private clearHtml(): void {
    this.detachKeyboard?.();
    this.detachKeyboard = undefined;
    this.htmlHost?.remove();
    this.htmlHost = undefined;
  }

  private setStatus(message: string, error = false): void {
    this.statusText?.setText(message);
    this.statusText?.setColor(error ? '#ff3355' : '#888899');
  }

  private buildChrome(): void {
    this.container = this.scene.add.container(0, 0).setDepth(1600);
    const dimmer = this.scene.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.88)
      .setInteractive();
    dimmer.on('pointerdown', () => this.close());
    this.container.add(dimmer);

    const panel = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 8);
    panel.add(
      this.scene.add
        .rectangle(0, 0, 620, 440, 0x12121c, 0.98)
        .setStrokeStyle(2, COLORS.neonCyan, 0.55)
        .setInteractive(),
    );
    panel.add(this.scene.add.rectangle(0, -218, 620, 1, COLORS.neonPink, 0.35));
    panel.add(this.scene.add.rectangle(0, -166, 88, 1, COLORS.neonPink, 0.75));

    this.titleText = this.scene.add
      .text(0, -184, 'ADMIN', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '22px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    panel.add(this.titleText);

    this.infoText = this.scene.add
      .text(0, -138, 'Search an account by username', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '12px',
        color: '#888899',
        align: 'center',
        wordWrap: { width: 540 },
      })
      .setOrigin(0.5);
    panel.add(this.infoText);

    this.statusText = this.scene.add
      .text(0, 188, 'ESC / CLOSE — BACK', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '11px',
        color: '#666677',
        align: 'center',
        wordWrap: { width: 540 },
      })
      .setOrigin(0.5);
    panel.add(this.statusText);

    this.container.add(panel);
  }

  private render(): void {
    this.clearHtml();
    if (!this.active) return;
    const fieldW = authFieldWidth() + 40;
    const { host, scale } = createOverlayHost(this.scene, this.user ? -8 : 36);
    this.htmlHost = host;
    const sx = scale.scaleX;
    const sy = scale.scaleY;

    const search = makeInput('text', 'username', 20);
    search.value = this.lastQuery;
    host.append(labeledField('Username', search, sx, sy, fieldW));
    host.append(
      overlayActionRow(
        sx,
        overlayTextButton('Look up', sx, sy, () => {
          void this.runLookup(search.value);
        }, true),
        overlayTextButton('Close', sx, sy, () => this.close()),
      ),
    );

    if (!this.user) {
      this.infoText?.setText('Search an account by username');
      this.setStatus('ESC or Close to return to the menu');
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      return;
    }

    const u = this.user;
    this.infoText?.setText('');
    const details = document.createElement('div');
    details.style.display = 'flex';
    details.style.flexDirection = 'column';
    details.style.gap = `${2 * sy}px`;
    details.style.maxHeight = `${150 * sy}px`;
    details.style.overflowY = 'auto';
    details.append(
      overlayDetailRow('Username', u.username, sx, sy, fieldW),
      overlayDetailRow('Email', u.email, sx, sy, fieldW),
      overlayDetailRow('Verified', u.emailVerified ? 'yes' : 'no', sx, sy, fieldW, u.emailVerified ? 'ok' : 'warn'),
      overlayDetailRow('Role', u.role, sx, sy, fieldW),
      overlayDetailRow(
        'Status',
        u.banned ? `banned${u.bannedReason ? ` — ${u.bannedReason}` : ''}` : 'active',
        sx,
        sy,
        fieldW,
        u.banned ? 'warn' : 'ok',
      ),
      overlayDetailRow('Claimed name', u.claimedName ?? '(none)', sx, sy, fieldW),
      overlayDetailRow('Created', new Date(u.createdAt).toLocaleDateString(), sx, sy, fieldW),
    );
    host.append(details);

    const reason = makeInput('text', 'off', 200);
    reason.placeholder = 'Ban reason (optional)';
    host.append(labeledField('Reason', reason, sx, sy, fieldW));

    const actions: HTMLButtonElement[] = [];
    if (u.claimedName) {
      actions.push(
        overlayTextButton('Release name', sx, sy, () => {
          void this.runReleaseName(u.claimedName!);
        }),
      );
    }
    if (u.banned) {
      actions.push(
        overlayTextButton('Unban', sx, sy, () => {
          void this.runUnban(u.username);
        }, true),
      );
    } else {
      actions.push(
        overlayTextButton('Ban', sx, sy, () => {
          void this.runBan(u.username, reason.value);
        }, 'danger'),
      );
    }
    if (canManageAdminRoles() && u.username.toLowerCase() !== 'theblueone') {
      if (u.role === 'admin') {
        actions.push(
          overlayTextButton('Revoke admin', sx, sy, () => {
            void this.runRevokeAdmin(u.username);
          }, 'danger'),
        );
      } else {
        actions.push(
          overlayTextButton('Grant admin', sx, sy, () => {
            void this.runGrantAdmin(u.username);
          }, true),
        );
      }
    }
    host.append(overlayActionRow(sx, ...actions));

    if (this.entries.length > 0) {
      const list = document.createElement('div');
      list.style.width = `${fieldW * sx}px`;
      list.style.maxHeight = `${110 * sy}px`;
      list.style.overflowY = 'auto';
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = `${4 * sy}px`;
      list.style.marginTop = `${6 * sy}px`;
      for (const entry of this.entries) {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.justifyContent = 'space-between';
        row.style.gap = `${8 * sx}px`;
        row.style.color = '#ccccdd';
        row.style.fontFamily = HTML_OVERLAY_FONT;
        row.style.fontSize = `${11 * sy}px`;
        const label = document.createElement('span');
        label.textContent = `${entry.mode}/${entry.difficulty}  score ${entry.score}  ${entry.displayName}`;
        row.append(
          label,
          overlayTextButton('Delete', sx, sy, () => {
            void this.runDeleteEntry(entry.id);
          }, 'danger'),
        );
        list.append(row);
      }
      host.append(list);
    } else {
      const empty = document.createElement('div');
      empty.style.color = '#666677';
      empty.style.fontFamily = HTML_OVERLAY_FONT;
      empty.style.fontSize = `${11 * sy}px`;
      empty.textContent = 'No recent leaderboard entries.';
      host.append(empty);
    }

    this.setStatus('Confirm destructive actions in the browser dialog');
    this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
  }

  private async runLookup(username: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.lastQuery = username.trim();
    this.setStatus('Looking up…');
    const result = await lookupAdminUser(this.lastQuery);
    this.busy = false;
    if (!result.ok || !result.user) {
      this.user = null;
      this.entries = [];
      this.setStatus(result.reason === 'not_found' ? 'No account with that username.' : 'Lookup failed.', true);
      this.render();
      return;
    }
    this.user = result.user;
    this.entries = result.entries ?? [];
    this.setStatus(`Loaded ${this.user.username}`);
    this.render();
  }

  private async refreshCurrent(): Promise<void> {
    if (!this.user) return;
    const result = await lookupAdminUser(this.user.username);
    if (result.ok && result.user) {
      this.user = result.user;
      this.entries = result.entries ?? [];
    }
    this.render();
  }

  private confirm(message: string): boolean {
    return window.confirm(message);
  }

  private async runDeleteEntry(entryId: string): Promise<void> {
    if (this.busy || !this.confirm('Delete this leaderboard entry?')) return;
    this.busy = true;
    const result = await deleteLeaderboardEntry(entryId);
    this.busy = false;
    if (!result.ok) {
      this.setStatus('Could not delete entry.', true);
      return;
    }
    this.setStatus('Entry deleted.');
    await this.refreshCurrent();
  }

  private async runReleaseName(displayName: string): Promise<void> {
    if (this.busy || !this.confirm(`Release claimed name "${displayName}"?`)) return;
    this.busy = true;
    const result = await releaseDisplayName(displayName);
    this.busy = false;
    if (!result.ok) {
      this.setStatus('Could not release name.', true);
      return;
    }
    this.setStatus('Name released.');
    await this.refreshCurrent();
  }

  private async runBan(username: string, reason: string): Promise<void> {
    if (this.busy || !this.confirm(`Ban account "${username}"? They cannot log in or submit scores.`)) return;
    this.busy = true;
    const result = await banUser(username, reason.trim() || undefined);
    this.busy = false;
    if (!result.ok) {
      this.setStatus('Ban failed.', true);
      return;
    }
    this.setStatus(result.mailSent ? 'Banned (email sent).' : 'Banned.');
    await this.refreshCurrent();
  }

  private async runUnban(username: string): Promise<void> {
    if (this.busy || !this.confirm(`Unban account "${username}"?`)) return;
    this.busy = true;
    const result = await unbanUser(username);
    this.busy = false;
    if (!result.ok) {
      this.setStatus('Unban failed.', true);
      return;
    }
    this.setStatus('Unbanned.');
    await this.refreshCurrent();
  }

  private async runGrantAdmin(username: string): Promise<void> {
    if (this.busy || !this.confirm(`Grant admin to "${username}"?`)) return;
    this.busy = true;
    const result = await grantAccountAdmin(username);
    this.busy = false;
    if (!result.ok) {
      this.setStatus('Grant admin failed.', true);
      return;
    }
    this.setStatus('Admin granted.');
    await this.refreshCurrent();
  }

  private async runRevokeAdmin(username: string): Promise<void> {
    if (this.busy || !this.confirm(`Revoke admin from "${username}"?`)) return;
    this.busy = true;
    const result = await revokeAccountAdmin(username);
    this.busy = false;
    if (!result.ok) {
      this.setStatus('Revoke admin failed.', true);
      return;
    }
    this.setStatus('Admin revoked.');
    await this.refreshCurrent();
  }
}
