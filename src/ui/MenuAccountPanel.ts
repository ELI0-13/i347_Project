import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/GameConfig';
import {
  accountErrorMessage,
  confirmAccountEmail,
  deleteAccount,
  getCurrentAccount,
  isLoggedIn,
  loginAccount,
  logoutAccount,
  markAccountOnboardingSkipped,
  registerAccount,
  requestPasswordReset,
  resendConfirmEmail,
  resetAccountPassword,
} from '../systems/AccountService';
import {
  attachPhaserSafeKeyboard,
  createOverlayHost,
  flashOverlayInputError,
  HTML_OVERLAY_FONT,
} from '../utils/HtmlOverlayForm';
import {
  appendConfirmCodeField,
  appendForgotFields,
  appendLoginFields,
  appendRegisterFields,
  appendResetFields,
  authFieldWidth,
  overlayActionRow,
  overlayLinkButton,
  overlayTextButton,
  passwordsMatch,
} from './AccountAuthForms';
import {
  labeledField,
  makeInput,
  overlayDetailRow,
  overlaySecretDetailRow,
} from './AccountFormDom';

export interface MenuAccountPanelCallbacks {
  onClose: () => void;
  onAuthChanged: () => void;
}

type AccountView = 'profile' | 'login' | 'register' | 'forgot' | 'reset' | 'delete';

export class MenuAccountPanel {
  private scene: Phaser.Scene;
  private callbacks: MenuAccountPanelCallbacks;
  private container?: Phaser.GameObjects.Container;
  private statusText?: Phaser.GameObjects.Text;
  private titleText?: Phaser.GameObjects.Text;
  private infoText?: Phaser.GameObjects.Text;
  private htmlHost?: HTMLDivElement;
  private detachKeyboard?: () => void;
  private unbindEsc?: () => void;
  private active = false;
  private busy = false;
  private view: AccountView = 'profile';
  private resetEmail = '';

  constructor(scene: Phaser.Scene, callbacks: MenuAccountPanelCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  show(): void {
    if (this.active) return;
    this.active = true;
    this.view = isLoggedIn() ? 'profile' : 'login';
    this.buildChrome();
    this.bindEsc();
    this.renderView();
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

  goBack(): void {
    if (this.view === 'delete' || this.view === 'forgot' || this.view === 'reset' || this.view === 'register') {
      this.view = isLoggedIn() ? 'profile' : 'login';
      this.renderView();
      return;
    }
    this.callbacks.onClose();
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
      this.goBack();
    };
    window.addEventListener('keydown', onKey, true);
    const kb = this.scene.input.keyboard;
    const onPhaserEsc = () => this.goBack();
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
        .rectangle(0, 0, 560, 400, 0x12121c, 0.98)
        .setStrokeStyle(2, COLORS.neonCyan, 0.55)
        .setInteractive(),
    );
    panel.add(this.scene.add.rectangle(0, -198, 560, 1, COLORS.neonPink, 0.35));
    panel.add(this.scene.add.rectangle(0, -146, 88, 1, COLORS.neonPink, 0.75));

    this.titleText = this.scene.add
      .text(0, -164, 'ACCOUNT', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '22px',
        color: '#ff006e',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    panel.add(this.titleText);

    this.infoText = this.scene.add
      .text(0, -118, '', {
        fontFamily: HTML_OVERLAY_FONT,
        fontSize: '12px',
        color: '#888899',
        align: 'center',
        lineSpacing: 6,
        wordWrap: { width: 480 },
      })
      .setOrigin(0.5);
    panel.add(this.infoText);

    this.statusText = this.scene.add
      .text(0, 168, 'ESC / CLOSE — BACK', {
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

  private appendCloseControl(host: HTMLDivElement, scaleX: number, scaleY: number): void {
    host.append(
      overlayTextButton('Close', scaleX, scaleY, () => this.close()),
    );
  }

  private renderView(): void {
    this.clearHtml();
    if (!this.active) return;
    const fieldW = authFieldWidth();
    const { host, scale } = createOverlayHost(this.scene, this.view === 'profile' ? 20 : 48);
    this.htmlHost = host;
    const sx = scale.scaleX;
    const sy = scale.scaleY;

    if (this.view === 'profile') {
      const account = getCurrentAccount();
      this.titleText?.setText('ACCOUNT');
      this.infoText?.setText('');
      this.setStatus('ESC or Close to return to the menu');

      if (account) {
        const created = new Date(account.createdAt).toLocaleDateString();
        const details = document.createElement('div');
        details.style.display = 'flex';
        details.style.flexDirection = 'column';
        details.style.gap = `${2 * sy}px`;
        details.append(
          overlayDetailRow('Username', account.username, sx, sy, fieldW),
          overlaySecretDetailRow('Email', account.email, sx, sy, fieldW),
          overlayDetailRow(
            'Verified',
            account.emailVerified ? 'yes' : 'pending — check your inbox',
            sx,
            sy,
            fieldW,
            account.emailVerified ? 'ok' : 'warn',
          ),
          overlayDetailRow('Created', created, sx, sy, fieldW),
        );
        host.append(details);
      } else {
        this.infoText?.setText('Not signed in.');
      }

      if (account && !account.emailVerified) {
        const code = appendConfirmCodeField(host, sx, sy, fieldW);
        host.append(
          overlayActionRow(
            sx,
            overlayTextButton('Confirm email', sx, sy, () => {
              void this.submitConfirm(code);
            }, true),
            overlayTextButton('Resend code', sx, sy, () => {
              void this.submitResend();
            }),
          ),
        );
      }

      host.append(
        overlayActionRow(
          sx,
          overlayTextButton('Log out', sx, sy, () => {
            void this.submitLogout();
          }),
          overlayTextButton('Delete account', sx, sy, () => {
            this.view = 'delete';
            this.renderView();
          }, 'danger'),
        ),
      );
      this.appendCloseControl(host, sx, sy);
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      return;
    }

    this.infoText?.setText('');

    if (this.view === 'delete') {
      this.titleText?.setText('DELETE ACCOUNT');
      this.infoText?.setText('This cannot be undone. Survive cloud progress on this account is removed. Type your password to confirm.');
      const password = makeInput('password', 'current-password', 128);
      host.append(labeledField('Password', password, sx, sy, fieldW));
      host.append(
        overlayTextButton('Delete forever', sx, sy, () => {
          void this.submitDelete(password);
        }, 'danger'),
        overlayLinkButton('Cancel', sy, () => {
          this.view = 'profile';
          this.renderView();
        }),
      );
      this.appendCloseControl(host, sx, sy);
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      window.setTimeout(() => password.focus(), 0);
      return;
    }

    if (this.view === 'login') {
      this.titleText?.setText('LOG IN');
      const { username, password } = appendLoginFields(host, sx, sy, fieldW);
      host.append(
        overlayTextButton('Log in', sx, sy, () => {
          void this.submitLogin(username, password);
        }, true),
        overlayLinkButton('Create an account', sy, () => {
          this.view = 'register';
          this.renderView();
        }),
        overlayLinkButton('Forgot password?', sy, () => {
          this.view = 'forgot';
          this.renderView();
        }),
      );
      this.setStatus('ESC or Close to return to the menu');
      this.appendCloseControl(host, sx, sy);
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      window.setTimeout(() => username.focus(), 0);
      return;
    }

    if (this.view === 'register') {
      this.titleText?.setText('CREATE ACCOUNT');
      const { username, email, password, confirm } = appendRegisterFields(host, sx, sy, fieldW);
      host.append(
        overlayTextButton('Create account', sx, sy, () => {
          void this.submitRegister(username, email, password, confirm);
        }, true),
        overlayLinkButton('Back to log in', sy, () => {
          this.view = 'login';
          this.renderView();
        }),
      );
      this.appendCloseControl(host, sx, sy);
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      window.setTimeout(() => username.focus(), 0);
      return;
    }

    if (this.view === 'forgot') {
      this.titleText?.setText('FORGOT PASSWORD');
      const { email } = appendForgotFields(host, sx, sy, fieldW);
      host.append(
        overlayTextButton('Send reset code', sx, sy, () => {
          void this.submitForgot(email);
        }, true),
        overlayLinkButton('Back', sy, () => {
          this.view = 'login';
          this.renderView();
        }),
      );
      this.appendCloseControl(host, sx, sy);
      this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
      window.setTimeout(() => email.focus(), 0);
      return;
    }

    this.titleText?.setText('RESET PASSWORD');
    const { email, code, password, confirm } = appendResetFields(host, sx, sy, this.resetEmail, fieldW);
    host.append(
      overlayTextButton('Reset and log in', sx, sy, () => {
        void this.submitReset(email, code, password, confirm);
      }, true),
    );
    this.appendCloseControl(host, sx, sy);
    this.detachKeyboard = attachPhaserSafeKeyboard(this.scene, host);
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
    this.view = 'profile';
    this.renderView();
    this.callbacks.onAuthChanged();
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
    this.view = 'profile';
    this.renderView();
    this.setStatus(
      result.mailSent === false
        ? 'Account created, but the confirmation email could not be sent. Use Resend from this panel.'
        : 'Account created. A confirmation code is on the way to your email.',
    );
    this.callbacks.onAuthChanged();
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
    this.view = 'profile';
    this.renderView();
    this.callbacks.onAuthChanged();
  }

  private async submitConfirm(code: HTMLInputElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const result = await confirmAccountEmail(code.value);
    this.busy = false;
    if (!this.active) return;
    if (!result.ok) {
      this.setStatus(accountErrorMessage(result.reason), true);
      return;
    }
    this.renderView();
    this.setStatus('Email confirmed.');
  }

  private async submitResend(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const result = await resendConfirmEmail();
    this.busy = false;
    if (!this.active) return;
    if (!result.ok) {
      this.setStatus(accountErrorMessage(result.reason), true);
      return;
    }
    this.setStatus('A new confirmation code is on the way.');
  }

  private async submitLogout(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    await logoutAccount();
    markAccountOnboardingSkipped();
    this.busy = false;
    if (!this.active) return;
    this.view = 'login';
    this.renderView();
    this.callbacks.onAuthChanged();
  }

  private async submitDelete(password: HTMLInputElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const result = await deleteAccount(password.value);
    this.busy = false;
    if (!this.active) return;
    if (!result.ok) {
      this.setStatus(accountErrorMessage(result.reason), true);
      flashOverlayInputError(password);
      return;
    }
    markAccountOnboardingSkipped();
    this.callbacks.onAuthChanged();
    this.callbacks.onClose();
  }
}
