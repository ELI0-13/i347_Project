import nodemailer from 'nodemailer';

/** @type {import('nodemailer').Transporter | null} */
let transporter = null;
let loggedMissing = false;

export function isMailConfigured() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS ?? '';
  return Boolean(host && user && pass);
}

function getTransporter() {
  if (transporter) return transporter;
  if (!isMailConfigured()) {
    if (!loggedMissing) {
      loggedMissing = true;
      console.warn('[mail] SMTP is not configured; account emails will not send.');
    }
    return null;
  }
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS ?? '';
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
  });
  return transporter;
}

/**
 * @param {string} value
 */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Check SMTP at boot so production logs show the real failure.
 * @returns {Promise<boolean>}
 */
export async function verifyMailer() {
  const transport = getTransporter();
  if (!transport) return false;
  const host = process.env.SMTP_HOST?.trim();
  const port = process.env.SMTP_PORT || '587';
  const user = process.env.SMTP_USER?.trim();
  try {
    await transport.verify();
    console.log(`[mail] SMTP ready (${host}:${port} as ${user})`);
    return true;
  } catch (err) {
    console.error('[mail] SMTP verify failed', err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * @param {{ to: string, subject: string, text: string, html?: string }} message
 * @returns {Promise<boolean>}
 */
export async function sendAccountMail(message) {
  const transport = getTransporter();
  if (!transport) return false;
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
  const payload = {
    from: `Flatlined <${from}>`,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  };
  try {
    const info = await transport.sendMail(payload);
    if (info.rejected?.length) {
      console.error('[mail] rejected', info.rejected, info.response);
      return false;
    }
    console.log(`[mail] sent "${message.subject}" (${info.response ?? 'ok'})`);
    return true;
  } catch (err) {
    console.error('[mail] send failed', err instanceof Error ? err.message : err);
    try {
      const retry = await transport.sendMail(payload);
      if (retry.rejected?.length) return false;
      console.log(`[mail] sent "${message.subject}" after retry`);
      return true;
    } catch (retryErr) {
      console.error('[mail] retry failed', retryErr instanceof Error ? retryErr.message : retryErr);
      return false;
    }
  }
}

/**
 * @param {string} username
 * @param {string} intro
 * @param {string} code
 */
function accountCodeText(username, intro, code) {
  return [
    `Hi ${username},`,
    '',
    intro,
    `Your code is: ${code}`,
    '',
    'This code expires in 15 minutes. If you did not request this, you can ignore this email.',
    '',
    '— Flatlined',
  ].join('\n');
}

/**
 * @param {string} username
 * @param {string} intro
 * @param {string} code
 */
function accountCodeHtml(username, intro, code) {
  return [
    `<p>Hi ${escapeHtml(username)},</p>`,
    `<p>${escapeHtml(intro)}</p>`,
    `<p>Your code is: <strong style="font-size:18px;letter-spacing:0.08em">${escapeHtml(code)}</strong></p>`,
    '<p>This code expires in 15 minutes. If you did not request this, you can ignore this email.</p>',
    '<p>— Flatlined</p>',
  ].join('');
}

/**
 * @param {string} username
 * @param {string} code
 */
export function confirmEmailBody(username, code) {
  return accountCodeText(
    username,
    'Confirm this inbox for your Flatlined account so you can recover it later.',
    code,
  );
}

/**
 * @param {string} username
 * @param {string} code
 */
export function confirmEmailHtml(username, code) {
  return accountCodeHtml(
    username,
    'Confirm this inbox for your Flatlined account so you can recover it later.',
    code,
  );
}

/**
 * @param {string} username
 * @param {string} code
 */
export function resetPasswordBody(username, code) {
  return confirmEmailBody(username, code);
}

/**
 * @param {string} username
 * @param {string} code
 */
export function resetPasswordHtml(username, code) {
  return confirmEmailHtml(username, code);
}

/**
 * @param {string} username
 * @param {string | null | undefined} reason
 */
export function banNoticeBody(username, reason) {
  const lines = [
    `Hi ${username},`,
    '',
    'Your Flatlined account has been suspended. You will not be able to log in or submit scores until an admin restores access.',
  ];
  if (reason) {
    lines.push('', `Reason: ${reason}`);
  }
  lines.push('', 'If you believe this was a mistake, reply to this email or contact support.', '', '— Flatlined');
  return lines.join('\n');
}

/**
 * @param {string} username
 * @param {string | null | undefined} reason
 */
export function banNoticeHtml(username, reason) {
  const parts = [
    `<p>Hi ${escapeHtml(username)},</p>`,
    '<p>Your Flatlined account has been suspended. You will not be able to log in or submit scores until an admin restores access.</p>',
  ];
  if (reason) {
    parts.push(`<p>Reason: ${escapeHtml(reason)}</p>`);
  }
  parts.push(
    '<p>If you believe this was a mistake, reply to this email or contact support.</p>',
    '<p>— Flatlined</p>',
  );
  return parts.join('');
}
