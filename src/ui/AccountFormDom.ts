import {
  HTML_OVERLAY_FONT,
  type OverlayButtonKind,
  styleOverlayButton,
  styleOverlayTextInput,
} from '../utils/HtmlOverlayForm';

export function labeledField(
  labelText: string,
  input: HTMLInputElement,
  scaleX: number,
  scaleY: number,
  width: number,
): HTMLLabelElement {
  const row = document.createElement('label');
  row.style.display = 'flex';
  row.style.alignItems = 'center';
  row.style.gap = `${8 * scaleX}px`;
  row.style.color = '#888899';
  row.style.fontFamily = HTML_OVERLAY_FONT;
  row.style.fontSize = `${12 * scaleY}px`;

  const label = document.createElement('span');
  label.textContent = labelText;
  label.style.width = `${150 * scaleX}px`;
  label.style.flexShrink = '0';

  styleOverlayTextInput(input, scaleX, scaleY, width);
  row.append(label, input);
  return row;
}

export function overlayDetailRow(
  labelText: string,
  valueText: string,
  scaleX: number,
  scaleY: number,
  width: number,
  tone: 'cyan' | 'ok' | 'warn' = 'cyan',
): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'fl-overlay-detail';
  row.style.width = `${width * scaleX}px`;
  row.style.padding = `${5 * scaleY}px 0`;
  row.style.fontSize = `${12 * scaleY}px`;

  const label = document.createElement('span');
  label.className = 'fl-overlay-detail-label';
  label.textContent = labelText;

  const value = document.createElement('span');
  value.className = tone === 'cyan' ? 'fl-overlay-detail-value' : `fl-overlay-detail-value is-${tone}`;
  value.textContent = valueText;

  row.append(label, value);
  return row;
}

const HIDDEN_EMAIL_MASK = '••••••••••••';

function eyeIconSvg(hidden: boolean): string {
  if (hidden) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="M4 20 20 4"/></svg>';
}

export function overlaySecretDetailRow(
  labelText: string,
  secret: string,
  scaleX: number,
  scaleY: number,
  width: number,
  tone: 'cyan' | 'ok' | 'warn' = 'cyan',
): HTMLDivElement {
  const row = overlayDetailRow(labelText, HIDDEN_EMAIL_MASK, scaleX, scaleY, width, tone);
  row.style.alignItems = 'center';
  const value = row.querySelector('.fl-overlay-detail-value');
  if (!(value instanceof HTMLElement)) return row;

  const wrap = document.createElement('div');
  wrap.className = 'fl-overlay-detail-secret';

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'fl-overlay-reveal';
  toggle.setAttribute('aria-label', `Show ${labelText.toLowerCase()}`);
  toggle.innerHTML = eyeIconSvg(true);

  let revealed = false;
  const sync = () => {
    value.textContent = revealed ? secret : HIDDEN_EMAIL_MASK;
    toggle.setAttribute('aria-label', `${revealed ? 'Hide' : 'Show'} ${labelText.toLowerCase()}`);
    toggle.innerHTML = eyeIconSvg(!revealed);
  };
  toggle.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    revealed = !revealed;
    sync();
  });

  value.replaceWith(wrap);
  wrap.append(value, toggle);
  return row;
}

export function overlayTextButton(
  text: string,
  scaleX: number,
  scaleY: number,
  onClick: () => void,
  variant: boolean | OverlayButtonKind = false,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = text;
  styleOverlayButton(btn, scaleX, scaleY, variant);
  btn.addEventListener('click', onClick);
  return btn;
}

export function overlayLinkButton(
  text: string,
  scaleY: number,
  onClick: () => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fl-overlay-link';
  btn.textContent = text;
  btn.style.fontSize = `${11 * scaleY}px`;
  btn.addEventListener('click', onClick);
  return btn;
}

export function overlayActionRow(scaleX: number, ...buttons: HTMLElement[]): HTMLDivElement {
  const row = document.createElement('div');
  row.style.display = 'flex';
  row.style.gap = `${10 * scaleX}px`;
  row.append(...buttons);
  return row;
}

export function makeInput(
  type: string,
  autocomplete: string,
  maxLength: number,
): HTMLInputElement {
  const input = document.createElement('input');
  input.type = type;
  input.autocomplete = autocomplete as HTMLInputElement['autocomplete'];
  input.spellcheck = false;
  input.maxLength = maxLength;
  return input;
}
