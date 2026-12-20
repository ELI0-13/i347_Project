import type Phaser from 'phaser';
import { MenuAdminButton } from './MenuAdminButton';
import { MenuAdminPanel } from './MenuAdminPanel';

export function createMenuAdminButton(scene: Phaser.Scene, onOpen: () => void): MenuAdminButton | null {
  return new MenuAdminButton(scene, onOpen);
}

export function createMenuAdminPanel(
  scene: Phaser.Scene,
  onClose: () => void,
): MenuAdminPanel | null {
  return new MenuAdminPanel(scene, { onClose });
}
