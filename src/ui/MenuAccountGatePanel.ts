import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import {
  accountErrorMessage,
  loginAccount,
  registerAccount,
  requestPasswordReset,
  resetAccountPassword,
} from '../systems/AccountService';
import {
  attachPhaserSafeKeyboard,
  createOverlayHost,
  flashOverlayInputError,
  HTML_OVERLAY_FONT,
} from '../utils/HtmlOverlayForm';
import {
  appendForgotFields,
  appendLoginFields,
  appendRegisterFields,
  appendResetFields,
  overlayActionRow,
  overlayLinkButton,
  overlayTextButton,
  passwordsMatch,
} from './AccountAuthForms';

export interface MenuAccountGatePanelCallbacks {
  onFinished: () => void;
  onSkip: () => void;
}

type GateView = 'register' | 'login' | 'forgot' | 'reset';

export class MenuAccountGatePanel {
  private scene: Phaser.Scene;
  private callbacks: MenuAccountGatePanelCallbacks;
  private container?: Phaser.GameObjects.Container;
  private statusText?: Phaser.GameObjects.Text;
  private titleText?: Phaser.GameObjects.Text;
  private subtitleText?: Phaser.GameObjects.Text;
  private htmlHost?: HTMLDivElement;
  private detachKeyboard?: () => void;
  private active = false;
  private busy = false;
  private view: GateView = 'register';
  private resetEmail = '';

  constructor(scene: Phaser.Scene, callbacks: MenuAccountGatePanelCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  show(): void {
    if (this.active) return;
    this.active = true;
    this.view = 'register';
    this.buildChrome();
    this.renderView();
  }

  hide(): void {
    this.active = false;
    this.busy = false;
    this.clearHtml();
    this.container?.destroy(true);
    this.container = undefined;
    this.statusText = undefined;
    this.titleText = undefined;
    this.subtitleText = undefined;
  }

  isActive(): boolean {
    return this.active;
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
    this.container.add(
      this.scene.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.88),
    );

    const panel = this.scene.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 8);
    panel.add(
      this.scene.add
        .rectangle(0, 0, 560, 430, 0x12121c, 0.98)
        .setStrokeStyle(2, COLORS.neonCyan, 0.55),
    );
    panel.add(this.scene.add.rectangle(0, -213, 560, 1, COLORS.neonPink, 0.35));
    panel.add(this.scene.add.rectangle(0, -160, 88, 1, COLORS.neonPink, 0.75));

    this.titleText = this.scene.add
      .text(0, -178, 'CREATE ACCOUNT', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '22px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    panel.add(this.titleText);

    this.subtitleText = this.scene.add
      .text(0, -148, 'Optional — To keep your progress across devices', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '12px',
        color: '#888899',
        align: 'center',
        wordWrap: { width: 480 },
      })
      .setOrigin(0.5);
    panel.add(this.subtitleText);

    this.statusText = this.scene.add
      .text(0, 178, '', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '11px',
        color: '#666677',
        align: 'center',
        wordWrap: { width: 480 },
      })
      .setOrigin(0.5);
    panel.add(this.statusText);

    this.container.add(panel);
  }

  private renderView(): void {
    this.clearHtml();
    if (!this.active) return;

    const titles: Record<GateView, [string, string]> = {
      register: ['CREATE ACCOUNT', 'Optional — To keep your progress across devices'],
      login: ['LOG IN', 'Welcome back — your progress loads from the server'],
      forgot: ['FORGOT PASSWORD', 'We will email a code if that username or inbox is on an account'],
      reset: ['RESET PASSWORD', 'Enter the 8-digit code from your email'],
    };
    this.titleText?.setText(titles[this.view][0]);
    this.subtitleText?.setText(titles[this.view][1]);
    this.setStatus('');

    const { host, scale } = createOverlayHost(this.scene, 6);
    this.htmlHost = host;
    const sx = scale.scaleX;
    const sy = scale.scaleY;

    if (this.view === 'register') {
      const { username, email, password, confirm } = appendRegisterFields(host, sx, sy);
      host.append(
        overlayActionRow(
          sx,
          overlayTextButton('Create account', sx, sy, () => {
            void this.submitRegister(username, email, password, confirm);
          }, true),
          overlayTextButton('Play as Anonymous', sx, sy, () => this.callbacks.onSkip()),
        ),
        overlayLinkButton('Already have an account? Log in', sy, () => {
          this.view = 'login';
          this.renderView();
        }),
      );
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      window.setTimeout(() => username.focus(), 0);
      return;
    }

    if (this.view === 'login') {
      const { username, password } = appendLoginFields(host, sx, sy);
      host.append(
        overlayActionRow(
          sx,
          overlayTextButton('Log in', sx, sy, () => {
            void this.submitLogin(username, password);
          }, true),
          overlayTextButton('Play as Anonymous', sx, sy, () => this.callbacks.onSkip()),
        ),
        overlayLinkButton('Create an account', sy, () => {
          this.view = 'register';
          this.renderView();
        }),
        overlayLinkButton('Forgot password?', sy, () => {
          this.view = 'forgot';
          this.renderView();
        }),
      );
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      window.setTimeout(() => username.focus(), 0);
      return;
    }

    if (this.view === 'forgot') {
      const { email } = appendForgotFields(host, sx, sy);
      host.append(
        overlayTextButton('Send reset code', sx, sy, () => {
          void this.submitForgot(email);
        }, true),
        overlayLinkButton('Back to log in', sy, () => {
          this.view = 'login';
          this.renderView();
        }),
      );
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      window.setTimeout(() => email.focus(), 0);
      return;
    }

    const { email, code, password, confirm } = appendResetFields(host, sx, sy, this.resetEmail);
    host.append(
      overlayTextButton('Reset and log in', sx, sy, () => {
        void this.submitReset(email, code, password, confirm);
      }, true),
      overlayLinkButton('Back', sy, () => {
        this.view = 'forgot';
        this.renderView();
      }),
    );
    this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
    window.setTimeout(() => code.focus(), 0);
  }

  private async submitRegister(
    username: HTMLInputElement,
    email: HTMLInputElement,
    password: HTMLInputElement,
    confirm: HTMLInputElement,
  ): Promise<void> {
    if (this.busy) return;
    if (!passwordsMatch(password, confirm)) {
      this.setStatus('Passwords do not match.', true);
      flashOverlayInputError(confirm);
      return;
    }
    this.busy = true;
    const result = await registerAccount({
      username: username.value,
      email: email.value,
      password: password.value,
    });
    this.busy = false;
    if (!this.active) return;
    if (!result.ok) {
      this.setStatus(accountErrorMessage(result.reason), true);
      return;
    }
    this.callbacks.onFinished();
  }

  private async submitLogin(username: HTMLInputElement, password: HTMLInputElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const result = await loginAccount(username.value, password.value);
    this.busy = false;
    if (!this.active) return;
    if (!result.ok) {
      this.setStatus(accountErrorMessage(result.reason), true);
      return;
    }
    this.callbacks.onFinished();
  }

  private async submitForgot(email: HTMLInputElement): Promise<void> {
    if (this.busy) return;
    if (!email.value.trim()) {
      this.setStatus('Enter the email or username on the account.', true);
      flashOverlayInputError(email);
      return;
    }
    this.busy = true;
    const result = await requestPasswordReset(email.value);
    this.busy = false;
    if (!this.active) return;
    if (!result.ok) {
      this.setStatus(accountErrorMessage(result.reason), true);
      return;
    }
    this.resetEmail = email.value.trim();
    this.view = 'reset';
    this.renderView();
    this.setStatus(
      'If that account exists, look for "Confirm your Flatlined email" — including spam.',
    );
  }

  private async submitReset(
    email: HTMLInputElement,
    code: HTMLInputElement,
    password: HTMLInputElement,
    confirm: HTMLInputElement,
  ): Promise<void> {
    if (this.busy) return;
    if (!passwordsMatch(password, confirm)) {
      this.setStatus('Passwords do not match.', true);
      flashOverlayInputError(confirm);
      return;
    }
    this.busy = true;
    const result = await resetAccountPassword({
      email: email.value,
      code: code.value,
      password: password.value,
    });
    this.busy = false;
    if (!this.active) return;
    if (!result.ok) {
      this.setStatus(accountErrorMessage(result.reason), true);
      return;
    }
    this.callbacks.onFinished();
  }
}
