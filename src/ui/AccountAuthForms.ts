import {
  labeledField,
  makeInput,
} from './AccountFormDom';

export const AUTH_CODE_LENGTH = 8;
const FIELD_W = 280;

export function authFieldWidth(): number {
  return FIELD_W;
}

export function passwordsMatch(
  password: HTMLInputElement,
  confirm: HTMLInputElement,
): boolean {
  return password.value === confirm.value;
}

export function appendLoginFields(
  host: HTMLElement,
  scaleX: number,
  scaleY: number,
  fieldW = FIELD_W,
): { username: HTMLInputElement; password: HTMLInputElement } {
  const username = makeInput('text', 'username', 120);
  const password = makeInput('password', 'current-password', 128);
  host.append(
    labeledField('Username or email', username, scaleX, scaleY, fieldW),
    labeledField('Password', password, scaleX, scaleY, fieldW),
  );
  return { username, password };
}

export function appendRegisterFields(
  host: HTMLElement,
  scaleX: number,
  scaleY: number,
  fieldW = FIELD_W,
): {
  username: HTMLInputElement;
  email: HTMLInputElement;
  password: HTMLInputElement;
  confirm: HTMLInputElement;
} {
  const username = makeInput('text', 'username', 20);
  const email = makeInput('email', 'email', 120);
  const password = makeInput('password', 'new-password', 128);
  const confirm = makeInput('password', 'new-password', 128);
  host.append(
    labeledField('Username', username, scaleX, scaleY, fieldW),
    labeledField('Email', email, scaleX, scaleY, fieldW),
    labeledField('Password', password, scaleX, scaleY, fieldW),
    labeledField('Confirm', confirm, scaleX, scaleY, fieldW),
  );
  return { username, email, password, confirm };
}

export function appendForgotFields(
  host: HTMLElement,
  scaleX: number,
  scaleY: number,
  fieldW = FIELD_W,
): { email: HTMLInputElement } {
  const email = makeInput('text', 'username', 120);
  host.append(labeledField('Email or username', email, scaleX, scaleY, fieldW));
  return { email };
}

export function appendResetFields(
  host: HTMLElement,
  scaleX: number,
  scaleY: number,
  resetEmail: string,
  fieldW = FIELD_W,
): {
  email: HTMLInputElement;
  code: HTMLInputElement;
  password: HTMLInputElement;
  confirm: HTMLInputElement;
} {
  const email = makeInput('text', 'username', 120);
  email.value = resetEmail;
  const code = makeInput('text', 'one-time-code', AUTH_CODE_LENGTH);
  const password = makeInput('password', 'new-password', 128);
  const confirm = makeInput('password', 'new-password', 128);
  host.append(
    labeledField('Email or username', email, scaleX, scaleY, fieldW),
    labeledField('Code', code, scaleX, scaleY, fieldW),
    labeledField('New password', password, scaleX, scaleY, fieldW),
    labeledField('Confirm', confirm, scaleX, scaleY, fieldW),
  );
  return { email, code, password, confirm };
}

export function appendConfirmCodeField(
  host: HTMLElement,
  scaleX: number,
  scaleY: number,
  fieldW = FIELD_W,
): HTMLInputElement {
  const code = makeInput('text', 'one-time-code', AUTH_CODE_LENGTH);
  host.append(labeledField('Email code', code, scaleX, scaleY, fieldW));
  return code;
}

export { overlayActionRow, overlayLinkButton, overlayTextButton } from './AccountFormDom';
