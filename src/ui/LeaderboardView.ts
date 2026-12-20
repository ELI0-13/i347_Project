import { COLORS } from '../config/GameConfig';
import type { Difficulty } from '../core/DifficultyConfig';
import { formatLeaderboardScore } from '../systems/LeaderboardService';
import { UI_CHROME } from './UiChrome';

export const LB_FONT = UI_CHROME.font;
export const LB_PANEL_FILL = UI_CHROME.panelFill;
export const LB_ROW_FILL = UI_CHROME.rowFill;

export const DIFFICULTY_ACCENT: Record<Difficulty, number> = {
  newbie: 0x7ec8e3,
  easy: 0x00ff88,
  medium: 0xffd166,
  hard: COLORS.neonPink,
};

export function lbColorCss(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export function lbRankColor(rank: number): string {
  if (rank === 1) return '#ffd166';
  if (rank === 2) return '#cdd6e4';
  if (rank === 3) return '#e09a6a';
  return '#7a8899';
}

export function fitLbName(name: string, maxChars: number): string {
  const trimmed = name.trim() || '—';
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxChars - 1))}…`;
}

export function formatLbTime(timeSec: number): string {
  const mins = Math.floor(Math.max(0, timeSec) / 60);
  const secs = Math.max(0, Math.round(timeSec)) % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatLbScore(score: number): string {
  return formatLeaderboardScore(score);
}

export interface LbRowView {
  container: Phaser.GameObjects.Container;
  setSurvivor: (
    entry:
      | {
          rank: number;
          displayName: string;
          score: number;
          kills: number;
          timeSec: number;
        }
      | undefined,
    slot: number,
    you: boolean,
  ) => void;
  setDuel: (
    entry:
      | {
          rank: number;
          displayName: string;
          wins: number;
          winRate: number;
        }
      | undefined,
    slot: number,
    you: boolean,
  ) => void;
}

export function createLeaderboardRow(
  scene: Phaser.Scene,
  width: number,
  height: number,
  kind: 'compact' | 'detail' | 'duel',
): LbRowView {
  const container = scene.add.container(0, 0);
  const bg = scene.add.rectangle(0, 0, width, height - 1, LB_ROW_FILL, 0).setOrigin(0.5);
  const rank = scene.add
    .text(-width / 2 + 8, 0, '', {
      fontFamily: LB_FONT,
      fontSize: kind === 'compact' ? '10px' : '11px',
      fontStyle: 'bold',
      color: '#7a8899',
    })
    .setOrigin(0, 0.5);
  const name = scene.add
    .text(-width / 2 + 28, 0, '', {
      fontFamily: LB_FONT,
      fontSize: kind === 'detail' ? '10px' : '11px',
      color: '#d8d8e8',
    })
    .setOrigin(0, 0.5);
  const meta = scene.add
    .text(width / 2 - 92, 0, '', {
      fontFamily: LB_FONT,
      fontSize: '9px',
      color: '#667788',
    })
    .setOrigin(1, 0.5)
    .setVisible(kind === 'duel');
  const score = scene.add
    .text(width / 2 - 8, 0, '', {
      fontFamily: LB_FONT,
      fontSize: kind === 'compact' ? '10px' : '11px',
      color: '#00f5d4',
      fontStyle: 'bold',
    })
    .setOrigin(1, 0.5);

  container.add([bg, rank, name, meta, score]);

  const paint = (
    filled: boolean,
    slot: number,
    rankValue: number,
    nameValue: string,
    scoreValue: string,
    metaValue: string,
    you: boolean,
  ): void => {
    const zebra = slot % 2 === 1;
    bg.setFillStyle(you ? 0x123028 : LB_ROW_FILL, you ? 0.7 : zebra ? 0.45 : 0.18);
    bg.setStrokeStyle(you ? 1 : 0, COLORS.neonCyan, you ? 0.45 : 0);

    if (!filled) {
      rank.setText(String(slot).padStart(2, ' '));
      rank.setColor('#3a4450');
      name.setText('—');
      name.setColor('#3a4450');
      score.setText('');
      meta.setText('');
      return;
    }

    rank.setText(String(rankValue).padStart(2, ' '));
    rank.setColor(lbRankColor(rankValue));
    name.setText(nameValue);
    name.setColor(you ? '#e8fff6' : rankValue <= 3 ? '#f0f0f8' : '#c0c0d0');
    score.setText(scoreValue);
    score.setColor(rankValue === 1 ? '#ffd166' : '#00f5d4');
    meta.setText(metaValue);
    meta.setColor(you ? '#88bbaa' : '#667788');
  };

  return {
    container,
    setSurvivor: (entry, slot, you) => {
      if (!entry) {
        paint(false, slot, slot, '', '', '', false);
        return;
      }
      const nameMax = 12;
      paint(
        true,
        slot,
        entry.rank,
        fitLbName(entry.displayName, nameMax),
        formatLbScore(entry.score),
        `${entry.kills} · ${formatLbTime(entry.timeSec)}`,
        you,
      );
    },
    setDuel: (entry, slot, you) => {
      if (!entry) {
        paint(false, slot, slot, '', '', '', false);
        return;
      }
      paint(
        true,
        slot,
        entry.rank,
        fitLbName(entry.displayName, 14),
        `${entry.winRate.toFixed(0)}%`,
        `${entry.wins}W`,
        you,
      );
    },
  };
}

export function createLiveStatus(
  scene: Phaser.Scene,
  x: number,
  y: number,
): {
  container: Phaser.GameObjects.Container;
  set: (value: 'connecting' | 'live' | 'offline') => void;
  destroy: () => void;
} {
  const container = scene.add.container(x, y);
  const label = scene.add
    .text(0, 0, 'SYNCING', {
      fontFamily: LB_FONT,
      fontSize: '10px',
      color: '#667788',
    })
    .setOrigin(1, 0.5);
  const dot = scene.add.circle(-label.width - 10, 1, 3, 0x667788, 1);
  container.add([dot, label]);

  let pulse: Phaser.Tweens.Tween | undefined;

  const stopPulse = (): void => {
    pulse?.stop();
    pulse = undefined;
    scene.tweens.killTweensOf(dot);
    if (dot.active) dot.setAlpha(1);
  };

  return {
    container,
    set: (value) => {
      stopPulse();
      if (value === 'live') {
        label.setText('LIVE');
        label.setColor('#00ff88');
        dot.setFillStyle(0x00ff88, 1);
        pulse = scene.tweens.add({
          targets: dot,
          alpha: 0.22,
          duration: 760,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
        dot.setPosition(-label.width - 10, 1);
        return;
      }
      if (value === 'offline') {
        label.setText('OFFLINE');
        label.setColor('#888899');
        dot.setFillStyle(0x667788, 1);
        dot.setPosition(-label.width - 10, 1);
        return;
      }
      label.setText('SYNCING');
      label.setColor('#667788');
      dot.setFillStyle(0x667788, 1);
      dot.setPosition(-label.width - 10, 1);
    },
    destroy: () => {
      stopPulse();
      container.destroy(true);
    },
  };
}
