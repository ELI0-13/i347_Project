import { COLORS, GAME_HEIGHT, GAME_WIDTH, MENU_LAYOUT } from '../config/GameConfig';
import { hasCompletedBeatSync, isLazyLoadAudioEnabled } from '../core/GameSettings';
import { fetchLastWeekSurvivorWinner, getMsUntilNextLeaderboardWeek } from '../systems/LeaderboardService';
import {
  bootstrapAccount,
  hasCompletedAccountOnboarding,
  markAccountOnboardingSkipped,
} from '../systems/AccountService';
import { generateTextures } from '../utils/TextureFactory';
import { goToScene, clearTransition } from '../core/SceneTransition';
import { MenuSettingsPanel, type MenuSettingsPanelCallbacks } from '../ui/MenuSettingsPanel';
import { MenuImportSongPanel } from '../ui/MenuImportSongPanel';
import { MenuEditSongPanel } from '../ui/MenuEditSongPanel';
import { MenuAmbience } from '../core/MenuAmbience';
import { CrtPostFx } from '../core/CrtPostFx';
import { MenuWalker } from '../ui/MenuWalker';
import { CustomSongStore } from '../systems/CustomSongStore';
import { MenuModeHub, type MenuLaunchPayload } from '../ui/MenuModeHub';
import { getWeeklyChallenge } from '../systems/WeeklyChallenge';
import { TUTORIAL_LEVEL_ID } from '../config/TutorialConfig';
import { MenuLeaderboardPanel } from '../ui/MenuLeaderboardPanel';
import { MenuSurvivorLeaderboardOverlay } from '../ui/MenuSurvivorLeaderboardOverlay';
import { MenuSurvivorSkillTreeOverlay } from '../ui/MenuSurvivorSkillTreeOverlay';

import { MenuLastWeekWinnerBadge } from '../ui/MenuLastWeekWinnerBadge';
import { MenuAccountGatePanel } from '../ui/MenuAccountGatePanel';
import { MenuAccountPanel } from '../ui/MenuAccountPanel';
import { MenuAccountButton } from '../ui/MenuAccountButton';
import type { MenuAdminButton } from '../ui/MenuAdminButton';
import type { MenuAdminPanel } from '../ui/MenuAdminPanel';
import { createMenuAdminButton, createMenuAdminPanel } from '../ui/createMenuAdmin.enabled';
import { isAdminAccessAllowed, refreshAdminAccess } from '../systems/AdminAccessService';
import { BackgroundAudioLoader } from '../systems/BackgroundAudioLoader';
import { MenuAudioLoadBar } from '../ui/MenuAudioLoadBar';
import { MenuDuelPanel } from '../ui/MenuDuelPanel';
import { MenuCosmeticsPanel } from '../ui/MenuCosmeticsPanel';

type MenuMode = 'hub' | 'settings' | 'cosmetics' | 'import' | 'editSong' | 'accountGate' | 'account' | 'admin' | 'duel';
type ImportReturnMode = 'hub' | 'settings';

interface MenuSceneData {
  openImport?: boolean;
}

export class MenuScene extends Phaser.Scene {
  private mode: MenuMode = 'hub';
  private hub?: MenuModeHub;
  private settingsPanel?: MenuSettingsPanel;
  private importPanel?: MenuImportSongPanel;
  private editPanel?: MenuEditSongPanel;
  private importReturnMode: ImportReturnMode = 'hub';
  private importReturnExpandCategory?: string;
  private decorContainer?: Phaser.GameObjects.Container;
  private menuAmbience?: MenuAmbience;
  private nowPlayingText?: Phaser.GameObjects.Text;
  private titleText?: Phaser.GameObjects.Text;
  private lastWeekWinnerBadge?: MenuLastWeekWinnerBadge;
  private lastWeekWinnerRefreshTimer?: Phaser.Time.TimerEvent;
  private menuWalker?: MenuWalker;
  private pendingOpenImport = false;
  private leaderboardPanel?: MenuLeaderboardPanel;
  private survivorLeaderboardOverlay?: MenuSurvivorLeaderboardOverlay;
  private survivorSkillTreeOverlay?: MenuSurvivorSkillTreeOverlay;
  private accountGatePanel?: MenuAccountGatePanel;
  private accountPanel?: MenuAccountPanel;
  private accountButton?: MenuAccountButton;
  private adminPanel?: MenuAdminPanel;
  private adminButton?: MenuAdminButton;
  private duelPanel?: MenuDuelPanel;
  private cosmeticsPanel?: MenuCosmeticsPanel;
  private audioLoadBar?: MenuAudioLoadBar;
  private audioLoadUnsub?: () => void;
  private deferredAudioReadyHandled = false;

  private readonly onMenuPointerDown = (pointer: Phaser.Input.Pointer) => {
    if (this.mode === 'settings' && this.settingsPanel?.isKeyBindListening()) {
      return;
    }

    if (this.mode === 'account') {
      if (pointer.rightButtonDown()) {
        pointer.event.preventDefault();
        this.accountPanel?.goBack();
      }
      return;
    }

    if (this.mode === 'admin') {
      return;
    }

    if (this.mode === 'accountGate') {
      return;
    }

    if (this.mode === 'duel') {
      return;
    }

    if (this.mode === 'settings' && this.settingsPanel?.isBeatSyncInputActive()) {
      if (pointer.rightButtonDown()) {
        pointer.event.preventDefault();
        this.settingsPanel.goBack();
        return;
      }
      if (pointer.leftButtonDown()) {
        this.settingsPanel.handleSyncPointerInput();
      }
      return;
    }

    if (this.mode === 'settings') {
      const hits = this.input.hitTestPointer(pointer);
      const hitSettingsUi = hits.some((obj) => {
        const input = (obj as Phaser.GameObjects.GameObject & { input?: { enabled: boolean } }).input;
        return Boolean(input?.enabled);
      });
      if (hitSettingsUi) return;
    }

    if (pointer.rightButtonDown()) {
      pointer.event.preventDefault();
      if (this.survivorSkillTreeOverlay?.isActive()) {
        this.closeSurvivorSkillTree();
        return;
      }
      if (this.survivorLeaderboardOverlay?.isActive()) {
        this.closeSurvivorLeaderboard();
        return;
      }
      this.handleMenuBack();
      return;
    }

    if (!pointer.leftButtonDown()) return;

    if (this.survivorSkillTreeOverlay?.isActive()) {
      if (this.survivorSkillTreeOverlay.handlePointerDown(pointer)) return;
      return;
    }

    if (this.survivorLeaderboardOverlay?.isActive()) {
      return;
    }

    if (this.mode === 'hub' && this.hub?.handlePointerDown(pointer)) {
      return;
    }

    const hits = this.input.hitTestPointer(pointer);
    const walkerSprite = this.menuWalker?.getSprite();
    const hitMenuButton = hits.some((obj) => {
      if (obj === walkerSprite) return false;
      const input = (obj as Phaser.GameObjects.GameObject & { input?: { enabled: boolean } }).input;
      return Boolean(input?.enabled);
    });
    if (hitMenuButton) return;

    this.handleMenuConfirm();
  };

  constructor() {
    super({ key: 'MenuScene' });
  }

  init(data: MenuSceneData = {}): void {
    this.pendingOpenImport = Boolean(data.openImport);
  }

  create(): void {
    clearTransition(this);
    this.physics.resume();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);
    this.mode = 'hub';

    generateTextures(this);
    this.input.setDefaultCursor('default');
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', this.onMenuPointerDown);

    this.buildBackdrop();
    this.buildTitle();

    this.hub = new MenuModeHub(this, {
      onLaunch: (payload) => this.handleLaunch(payload),
      onEditCustomSong: (songId) => this.openEditSong(songId),
      onDeleteCustomSong: (songId) => void this.deleteCustomSong(songId),
      onSongPreview: (songId) => this.previewMenuSong(songId),
      onOpenLeaderboard: (categoryId) => this.openModeLeaderboard(categoryId),
      onOpenImportSong: () => this.openImportFromSurvivor(),
      onOpenSkillTree: (categoryId) => this.openModeSkillTree(categoryId),
    });

    this.menuWalker = new MenuWalker(this);

    this.menuAmbience = new MenuAmbience(this, {
      onBeat: () => {
        this.hub?.pulseToBeat();
        this.pulseTitleOnBeat();
        this.pulseNowPlayingLabel();
        this.pulseLastWeekWinnerOnBeat();
      },
      onPreviewChange: () => this.syncNowPlayingLabel(),
    });
    if (this.canPlayMenuAmbience()) {
      this.menuAmbience.start();
    }

    this.nowPlayingText = this.add
      .text(GAME_WIDTH / 2, MENU_LAYOUT.nowPlayingY, '', {
        fontFamily: 'Courier New',
        fontSize: '13px',
        color: '#777788',
      })
      .setOrigin(0.5)
      .setDepth(50);
    this.syncNowPlayingLabel();

    this.hub.show();

    this.leaderboardPanel = new MenuLeaderboardPanel(this);
    this.leaderboardPanel.show();

    if (isLazyLoadAudioEnabled()) {
      this.audioLoadBar = new MenuAudioLoadBar(this);
      this.audioLoadBar.attach();
      this.audioLoadUnsub = BackgroundAudioLoader.subscribe((progress) => {
        if (progress.complete && progress.total > 0 && !this.deferredAudioReadyHandled) {
          if (this.canPlayMenuAmbience()) {
            this.deferredAudioReadyHandled = true;
            this.menuAmbience?.onDeferredAudioLibraryReady();
          }
        } else if (this.canPlayMenuAmbience()) {
          this.menuAmbience?.ensurePlaying();
        }
        this.syncNowPlayingLabel();
      });
      BackgroundAudioLoader.start(this);
    }

    CrtPostFx.clearCamera(this.cameras.main);

    this.accountButton = new MenuAccountButton(this, () => this.openAccountPanel());
    this.adminButton = createMenuAdminButton(this, () => this.openAdminPanel()) ?? undefined;

    if (!hasCompletedBeatSync()) {
      this.openFirstLaunchBeatSync();
    } else {
      if (!hasCompletedAccountOnboarding()) {
        this.hub?.setVisible(false);
        this.leaderboardPanel?.hide();
      }
      void this.finishAccountBootstrap();
    }
  }

  update(): void {
    if (this.mode === 'accountGate' || this.mode === 'account' || this.mode === 'admin') {
      this.menuWalker?.setActive(false);
      this.input.setDefaultCursor('default');
      return;
    }

    if (this.survivorSkillTreeOverlay?.isActive()) {
      this.menuWalker?.setActive(false);
      this.input.setDefaultCursor('default');
      return;
    }

    if (this.survivorLeaderboardOverlay?.isActive()) {
      this.menuWalker?.setActive(false);
      this.input.setDefaultCursor('default');
      return;
    }

    if (this.mode === 'settings') {
      const syncActive = this.settingsPanel?.isBeatSyncInputActive() ?? false;
      this.menuWalker?.setActive(false);
      this.input.setDefaultCursor(syncActive ? 'pointer' : 'default');
      this.settingsPanel?.update();
      return;
    }

    if (this.mode === 'hub' && this.hub?.isVisible()) {
      const hubExpanded = this.hub.isExpanded();
      this.leaderboardPanel?.setPanelVisible(!hubExpanded);
      if (hubExpanded) {
        this.menuWalker?.setActive(false);
        this.input.setDefaultCursor('default');
        this.hub.updatePanelInput();
      } else {
        this.menuWalker?.setActive(true, 130);
        this.menuWalker?.update();
        if (this.menuWalker) {
          const pointer = this.input.activePointer;
          const x =
            this.menuWalker.getInputMode() === 'mouse' ? pointer.x : this.menuWalker.x;
          const y =
            this.menuWalker.getInputMode() === 'mouse' ? pointer.y : this.menuWalker.y;
          this.hub.updateWalkerSelection(x, y);
        }
      }
      return;
    }

    this.menuWalker?.setActive(false);
  }

  private handleMenuConfirm(): void {
    if (this.mode === 'hub') {
      this.hub?.confirmSelection();
    } else if (this.mode === 'settings') {
      this.settingsPanel?.confirmSelection();
    }
  }

  private handleMenuBack(): void {
    if (this.survivorSkillTreeOverlay?.isActive()) {
      this.closeSurvivorSkillTree();
      return;
    }
    if (this.survivorLeaderboardOverlay?.isActive()) {
      this.closeSurvivorLeaderboard();
      return;
    }
    if (this.mode === 'hub') {
      this.hub?.goBack();
    } else if (this.mode === 'settings') {
      this.settingsPanel?.goBack();
    } else if (this.mode === 'cosmetics') {
      this.closeCosmetics();
    } else if (this.mode === 'import') {
      this.importPanel?.goBack();
    } else if (this.mode === 'editSong') {
      this.editPanel?.goBack();
    } else if (this.mode === 'duel') {
      this.duelPanel?.goBack();
    } else if (this.mode === 'account') {
      this.accountPanel?.goBack();
    }
  }

  private onShutdown(): void {
    CrtPostFx.clearCamera(this.cameras.main);
    this.input.off('pointerdown', this.onMenuPointerDown);
    this.menuWalker?.destroy();
    this.menuWalker = undefined;
    this.menuAmbience?.stop();
    this.settingsPanel?.hide();
    this.importPanel?.hide();
    this.editPanel?.hide();
    this.hub?.hide();
    this.leaderboardPanel?.hide();
    this.leaderboardPanel = undefined;
    this.survivorLeaderboardOverlay?.hide();
    this.survivorLeaderboardOverlay = undefined;
    this.survivorSkillTreeOverlay?.hide();
    this.survivorSkillTreeOverlay = undefined;
    this.accountGatePanel?.hide();
    this.accountGatePanel = undefined;
    this.accountPanel?.hide();
    this.accountPanel = undefined;
    this.accountButton?.destroy();
    this.accountButton = undefined;
    this.audioLoadBar?.destroy();
    this.audioLoadBar = undefined;
    this.audioLoadUnsub?.();
    this.audioLoadUnsub = undefined;
    this.decorContainer?.destroy(true);
    this.lastWeekWinnerRefreshTimer?.remove(false);
    this.lastWeekWinnerRefreshTimer = undefined;
    this.lastWeekWinnerBadge?.destroy();
    this.lastWeekWinnerBadge = undefined;
  }

  private async refreshLastWeekWinner(): Promise<void> {
    if (!this.lastWeekWinnerBadge) return;
    const winner = await fetchLastWeekSurvivorWinner();
    this.lastWeekWinnerBadge?.setWinner(winner);
  }

  private scheduleLastWeekWinnerRefresh(): void {
    this.lastWeekWinnerRefreshTimer?.remove(false);
    this.lastWeekWinnerRefreshTimer = this.time.delayedCall(
      getMsUntilNextLeaderboardWeek(),
      () => {
        void this.refreshLastWeekWinner();
        this.scheduleLastWeekWinnerRefresh();
      },
    );
  }

  private buildBackdrop(): void {
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, COLORS.bg);

    this.decorContainer = this.add.container(0, 0).setDepth(0);

    for (let i = 0; i < 12; i++) {
      const line = this.add
        .rectangle(GAME_WIDTH / 2, MENU_LAYOUT.decorLineStartY + i * 34, GAME_WIDTH - 48, 1, COLORS.floorAlt, 0.35)
        .setOrigin(0.5);
      this.decorContainer.add(line);
    }

    const frame = this.add
      .rectangle(GAME_WIDTH / 2, MENU_LAYOUT.decorFrameY, GAME_WIDTH - 32, 224, 0x000000, 0)
      .setStrokeStyle(1, COLORS.neonCyan, 0.12);
    this.decorContainer.add(frame);
  }

  private buildTitle(): void {
    const tipY = MENU_LAYOUT.tipY;

    this.add
      .rectangle(GAME_WIDTH / 2, tipY, GAME_WIDTH - 56, 26, 0x101018, 0.9)
      .setStrokeStyle(1, COLORS.neonCyan, 0.22)
      .setDepth(50);

    this.add
      .text(
        GAME_WIDTH / 2,
        tipY,
        'WASD / ARROWS MOVE  •  LMB SHOOT  •  F MELEE  •  RMB GRENADE  •  SPACE DASH  •  ESC PAUSE',
        {
          fontFamily: 'Courier New',
          fontSize: '9px',
          color: '#667788',
        },
      )
      .setOrigin(0.5)
      .setDepth(51);

    this.titleText = this.add
      .text(GAME_WIDTH / 2, MENU_LAYOUT.titleY, 'Flatlined', {
        fontFamily: 'Courier New',
        fontSize: '52px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(50);

    this.lastWeekWinnerBadge = new MenuLastWeekWinnerBadge(
      this,
      GAME_WIDTH - 27,
      MENU_LAYOUT.lastWeekWinnerY,
    );
    void this.refreshLastWeekWinner();
    this.scheduleLastWeekWinnerRefresh();

    this.add
      .text(GAME_WIDTH / 2, MENU_LAYOUT.subtitleY, 'TheBlueOne', {
        fontFamily: 'Courier New', fontSize: '24px', color: '#00f5d4',
      }).setOrigin(0.5).setDepth(50);
  }

  private openModeLeaderboard(categoryId: string): void {
    if (categoryId !== 'survivor') return;
    this.survivorLeaderboardOverlay?.hide();
    this.survivorLeaderboardOverlay = new MenuSurvivorLeaderboardOverlay(this, {
      onClose: () => this.closeSurvivorLeaderboard(),
    });
    this.survivorLeaderboardOverlay.show();
  }

  private closeSurvivorLeaderboard(): void {
    this.survivorLeaderboardOverlay?.hide();
    this.survivorLeaderboardOverlay = undefined;
    this.leaderboardPanel?.refreshHighlight();
  }

  private openModeSkillTree(categoryId: string): void {
    if (categoryId !== 'survivor') return;
    this.survivorSkillTreeOverlay?.hide();
    this.survivorSkillTreeOverlay = new MenuSurvivorSkillTreeOverlay(this, {
      onClose: () => this.closeSurvivorSkillTree(),
    });
    this.survivorSkillTreeOverlay.show();
  }

  private closeSurvivorSkillTree(): void {
    this.survivorSkillTreeOverlay?.hide();
    this.survivorSkillTreeOverlay = undefined;
    if (this.hub?.isExpanded()) {
      this.hub.refreshSurvivorSkillCoins();
    }
  }

  private handleLaunch(payload: MenuLaunchPayload): void {
    if (payload.kind === 'settings') {
      this.openSettings();
      return;
    }

    if (payload.kind === 'cosmetics') {
      this.openCosmetics();
      return;
    }

    if (payload.kind === 'duel') {
      this.openDuelPanel(payload.mode);
      return;
    }

    this.menuAmbience?.stop();
    this.sound.stopAll();
    this.settingsPanel?.hide();
    this.settingsPanel = undefined;

    if (payload.kind === 'level') {
      goToScene(this, 'GameScene', { levelId: payload.levelId });
    } else if (payload.kind === 'tutorial') {
      goToScene(this, 'GameScene', { levelId: TUTORIAL_LEVEL_ID, tutorial: true });
    } else if (payload.kind === 'survivor') {
      if ('weekly' in payload && payload.weekly) {
        const challenge = getWeeklyChallenge();
        goToScene(this, 'SurvivorScene', {
          songId: challenge.songId,
          weekly: true,
          challengeBans: challenge.bannedUpgradeIds,
        });
      } else if ('rotate' in payload && payload.rotate) {
        goToScene(this, 'SurvivorScene', { rotateSongs: true });
      } else if ('songId' in payload) {
        goToScene(this, 'SurvivorScene', {
          songId: payload.songId,
          daily: Boolean(payload.daily),
        });
      }
    } else if (payload.kind === 'roguelike') {
      goToScene(this, 'RoguelikeScene');
    }
  }

  private duelPanelSession = 0;

  private openDuelPanel(mode: 'quickplay' | 'create_lobby' | 'join_lobby'): void {
    this.mode = 'duel';
    this.accountButton?.hide();
    this.menuAmbience?.pause();
    this.hub?.setVisible(false);
    this.leaderboardPanel?.hide();
    this.menuWalker?.setActive(false);
    this.duelPanel?.hide();
    this.duelPanelSession++;
    const session = this.duelPanelSession;
    this.duelPanel = new MenuDuelPanel(this, mode, {
      onClose: () => {
        if (session === this.duelPanelSession) this.closeDuelPanel();
      },
    });
    this.duelPanel.show();
  }

  private closeDuelPanel(): void {
    this.duelPanel?.hide();
    this.duelPanel = undefined;
    this.mode = 'hub';
    this.hub?.dismissExpand();
    this.hub?.setVisible(true);
    this.leaderboardPanel?.show();
    this.accountButton?.show();
    this.menuWalker?.setActive(true);
    if (this.canPlayMenuAmbience()) {
      this.menuAmbience?.resume();
    }
  }

  private openSettings(): void {
    this.mode = 'settings';
    this.accountButton?.hide();
    this.previewMenuSong(null);
    this.menuAmbience?.pause();
    this.settingsPanel?.hide();
    this.settingsPanel = new MenuSettingsPanel(this, this.menuSettingsCallbacks(() => this.closeSettings()));
    this.settingsPanel.show();
  }

  private openCosmetics(): void {
    this.mode = 'cosmetics';
    this.accountButton?.hide();
    this.previewMenuSong(null);
    this.hub?.setVisible(false);
    this.leaderboardPanel?.hide();
    this.menuWalker?.setActive(false);
    this.cosmeticsPanel?.hide();
    this.cosmeticsPanel = new MenuCosmeticsPanel(this, {
      onClose: () => this.closeCosmetics(),
    });
    this.cosmeticsPanel.show();
  }

  private closeCosmetics(): void {
    this.cosmeticsPanel?.hide();
    this.cosmeticsPanel = undefined;
    this.mode = 'hub';
    this.hub?.dismissExpand();
    this.hub?.setVisible(true);
    this.leaderboardPanel?.show();
    this.accountButton?.show();
    this.menuWalker?.setActive(true);
  }

  private openFirstLaunchBeatSync(): void {
    this.mode = 'settings';
    this.menuAmbience?.stop();
    this.hub?.setVisible(false);
    this.leaderboardPanel?.hide();
    this.menuWalker?.setActive(false);
    this.settingsPanel?.hide();
    this.settingsPanel = new MenuSettingsPanel(this, {
      onBack: () => {},
      onImport: () => this.openImport(true),
      onBeatSyncActiveChange: (active) => {
        if (active) {
          this.menuAmbience?.pause();
        }
      },
    });
    this.settingsPanel.showFirstLaunchBeatSync(() => {
      void this.finishAccountBootstrap();
    });
  }

  private async finishAccountBootstrap(): Promise<void> {
    await bootstrapAccount();
    if (!this.sys.isActive()) return;
    await this.refreshAdminChrome();
    if (!hasCompletedAccountOnboarding()) {
      this.openAccountGate();
      return;
    }
    this.accountButton?.show();
    this.adminButton?.refresh();
    if (this.pendingOpenImport) {
      this.pendingOpenImport = false;
      this.openSettings();
      this.openImport(true);
    }
  }

  private openAccountGate(): void {
    this.settingsPanel?.hide();
    this.settingsPanel = undefined;
    this.mode = 'accountGate';
    this.menuAmbience?.pause();
    this.hub?.setVisible(false);
    this.leaderboardPanel?.hide();
    this.accountButton?.hide();
    this.adminButton?.hide();
    this.menuWalker?.setActive(false);
    this.accountGatePanel?.hide();
    this.accountGatePanel = new MenuAccountGatePanel(this, {
      onFinished: () => this.finishAccountGate(),
      onSkip: () => {
        markAccountOnboardingSkipped();
        this.finishAccountGate();
      },
    });
    this.accountGatePanel.show();
  }

  private finishAccountGate(): void {
    this.accountGatePanel?.hide();
    this.accountGatePanel = undefined;
    this.accountButton?.show();
    void this.refreshAdminChrome();
    this.enterHubFromOnboarding();
  }

  private async refreshAdminChrome(): Promise<void> {
    await refreshAdminAccess();
    this.adminButton?.refresh();
  }

  private openAccountPanel(): void {
    if (this.mode === 'accountGate' || this.mode === 'settings' || this.mode === 'import' || this.mode === 'editSong' || this.mode === 'duel' || this.mode === 'admin') {
      return;
    }
    this.mode = 'account';
    this.accountPanel?.hide();
    this.accountPanel = new MenuAccountPanel(this, {
      onClose: () => this.closeAccountPanel(),
      onAuthChanged: () => {
        this.accountButton?.refresh();
        this.leaderboardPanel?.refreshHighlight();
        void this.refreshAdminChrome();
      },
    });
    this.accountPanel.show();
  }

  private closeAccountPanel(): void {
    this.accountPanel?.hide();
    this.accountPanel = undefined;
    this.mode = 'hub';
    this.accountButton?.show();
    this.adminButton?.refresh();
  }

  private openAdminPanel(): void {
    if (
      this.mode === 'accountGate' ||
      this.mode === 'settings' ||
      this.mode === 'import' ||
      this.mode === 'editSong' ||
      this.mode === 'duel' ||
      this.mode === 'account' ||
      !isAdminAccessAllowed()
    ) {
      return;
    }
    const panel = createMenuAdminPanel(this, () => this.closeAdminPanel());
    if (!panel) return;
    this.mode = 'admin';
    this.adminPanel?.hide();
    this.adminPanel = panel;
    this.adminPanel.show();
  }

  private closeAdminPanel(): void {
    this.adminPanel?.hide();
    this.adminPanel = undefined;
    this.mode = 'hub';
    this.accountButton?.show();
    this.adminButton?.refresh();
  }

  private enterHubFromOnboarding(): void {
    this.settingsPanel?.hide();
    this.settingsPanel = undefined;
    this.mode = 'hub';
    this.hub?.setVisible(true);
    this.leaderboardPanel?.show();
    this.menuAmbience?.start();
    this.menuAmbience?.refreshVolume();
    this.applyDeferredAudioLibraryIfReady();
    this.syncNowPlayingLabel();
  }

  /** Lazy audio may finish during beat sync / name entry — apply once the hub can play music. */
  private applyDeferredAudioLibraryIfReady(): void {
    if (!isLazyLoadAudioEnabled()) return;
    if (this.deferredAudioReadyHandled) return;
    if (!BackgroundAudioLoader.isMenuLibraryReady()) return;
    if (!this.canPlayMenuAmbience()) return;

    this.deferredAudioReadyHandled = true;
    this.menuAmbience?.onDeferredAudioLibraryReady();
    this.syncNowPlayingLabel();
  }

  /** Menu music stays off while settings are open and during first-run onboarding. */
  private canPlayMenuAmbience(): boolean {
    if (this.mode === 'settings') return false;
    if (!hasCompletedBeatSync()) return false;
    if (this.mode === 'accountGate') return false;
    if (this.settingsPanel?.isFirstLaunchFlow()) return false;
    if (this.settingsPanel?.isBeatSyncInputActive()) return false;
    return true;
  }

  private menuSettingsCallbacks(onBack: () => void): MenuSettingsPanelCallbacks {
    return {
      onBack,
      onImport: () => this.openImport(true),
      onBeatSyncActiveChange: (active) => {
        if (active) {
          this.menuAmbience?.pause();
        }
      },
    };
  }

  private closeSettings(): void {
    this.settingsPanel?.hide();
    this.settingsPanel = undefined;
    this.mode = 'hub';
    this.menuWalker?.refreshKeyBindings();
    this.hub?.refreshKeyBindings();
    this.hub?.setVisible(true);
    this.leaderboardPanel?.show();
    this.leaderboardPanel?.refreshHighlight();
    this.accountButton?.show();
    this.adminButton?.refresh();
    this.menuAmbience?.resume();
    this.menuAmbience?.refreshVolume();
  }

  private openImportFromSurvivor(): void {
    this.importReturnExpandCategory = 'survivor';
    this.openImport(false);
  }

  private openImport(fromSettings = false): void {
    this.importReturnMode = fromSettings ? 'settings' : 'hub';
    this.mode = 'import';
    this.accountButton?.hide();
    this.menuAmbience?.pause();
    this.leaderboardPanel?.hide();
    if (fromSettings) {
      this.settingsPanel?.hide();
      this.settingsPanel = undefined;
    } else {
      this.hub?.setVisible(false);
    }
    this.importPanel?.hide();
    this.importPanel = new MenuImportSongPanel(this, {
      onBack: () => this.closeImport(),
      onImported: () => this.hub?.refreshCategories(),
    });
    this.importPanel.show();
  }

  private closeImport(): void {
    this.importPanel?.hide();
    this.importPanel = undefined;
    this.hub?.refreshCategories();

    if (this.importReturnMode === 'settings') {
      this.mode = 'settings';
      this.settingsPanel = new MenuSettingsPanel(this, this.menuSettingsCallbacks(() => this.closeSettings()));
      this.settingsPanel.show();
      this.menuWalker?.refreshKeyBindings();
    } else {
      this.mode = 'hub';
      this.hub?.setVisible(true);
      this.hub?.refreshCategories();
      const reopen = this.importReturnExpandCategory;
      this.importReturnExpandCategory = undefined;
      if (reopen) {
        this.hub?.openCategoryById(reopen);
      }
      this.leaderboardPanel?.show();
      this.accountButton?.show();
      this.restartMenuAmbience();
    }
  }

  private openEditSong(songId: string): void {
    this.mode = 'editSong';
    this.accountButton?.hide();
    this.menuAmbience?.pause();
    this.leaderboardPanel?.hide();
    this.hub?.dismissExpand();
    this.hub?.setVisible(false);
    this.editPanel?.hide();
    this.editPanel = new MenuEditSongPanel(this, songId, {
      onBack: () => this.closeEditSong(),
      onSaved: () => this.closeEditSong(true),
    });
    this.editPanel.show();
  }

  private closeEditSong(saved = false): void {
    this.editPanel?.hide();
    this.editPanel = undefined;
    this.mode = 'hub';
    this.hub?.setVisible(true);
    this.hub?.refreshCategories();
    this.leaderboardPanel?.show();
    this.accountButton?.show();
    if (saved) {
      this.restartMenuAmbience();
    } else {
      this.menuAmbience?.resume();
    }
  }

  private async deleteCustomSong(songId: string): Promise<void> {
    await CustomSongStore.remove(songId);
    this.hub?.refreshCategories();
    this.restartMenuAmbience();
  }

  private restartMenuAmbience(): void {
    this.menuAmbience?.stop();
    this.menuAmbience = new MenuAmbience(this, {
      onBeat: () => {
        this.hub?.pulseToBeat();
        this.pulseTitleOnBeat();
        this.pulseNowPlayingLabel();
        this.pulseLastWeekWinnerOnBeat();
      },
      onPreviewChange: () => this.syncNowPlayingLabel(),
    });
    this.menuAmbience.start();
    this.syncNowPlayingLabel();
  }

  private previewMenuSong(songId: string | null): void {
    this.menuAmbience?.previewSong(songId);
  }

  private syncNowPlayingLabel(): void {
    if (!this.nowPlayingText?.active) return;
    this.nowPlayingText.setText(this.menuAmbience?.getNowPlayingLabel() ?? '');
  }

  /** Horizontal squeeze + color flash — distinct from card / label scale pulses. */
  private pulseTitleOnBeat(): void {
    if (!this.titleText?.active || this.mode !== 'hub') return;

    const baseY = MENU_LAYOUT.titleY;
    this.titleText.setTint(0xffffff);
    this.tweens.add({
      targets: this.titleText,
      scaleX: 1.09,
      scaleY: 0.9,
      y: baseY + 4,
      duration: 95,
      yoyo: true,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.titleText?.setPosition(GAME_WIDTH / 2, baseY);
        this.titleText?.setScale(1);
        this.titleText?.clearTint();
      },
    });
  }

  private pulseLastWeekWinnerOnBeat(): void {
    if (this.mode !== 'hub') return;
    this.lastWeekWinnerBadge?.pulseOnBeat();
  }

  private pulseNowPlayingLabel(): void {
    if (!this.nowPlayingText?.active || this.mode !== 'hub') return;
    this.tweens.add({
      targets: this.nowPlayingText,
      scale: 1.08,
      alpha: 1,
      duration: 80,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => this.nowPlayingText?.setScale(1),
    });
  }
}
