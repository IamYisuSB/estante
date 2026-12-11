/** Envío de correos con el SMTP configurado en Ajustes → Correo. */
import nodemailer from 'nodemailer';
import { getSettings, type SmtpSettings } from './settings.js';

function transport(smtp: SmtpSettings) {
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

export async function mailEnabled() {
  const s = await getSettings();
  return !!(s.smtp?.host && s.smtp.from);
}

export type Mail = { to: string; subject: string; text: string; html?: string };

/** Envía con los ajustes guardados (o con otros, para probar antes de guardar). */
export async function sendMail(mail: Mail, smtp?: SmtpSettings) {
  const s = await getSettings();
  const conf = smtp ?? s.smtp;
  if (!conf?.host || !conf.from) throw new Error('El correo no está configurado');
  await transport(conf).sendMail({ from: conf.from, ...mail });
}

const escape = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Correo sencillo: título, texto, unos datos opcionales (etiqueta: valor) y, si hace falta, un botón.
 */
export function simpleMail(opts: {
  title: string;
  intro: string;
  details?: [string, string][];
  button?: string;
  url?: string;
  outro?: string;
}) {
  const details = opts.details ?? [];
  const text = [
    opts.intro,
    details.map(([k, v]) => `${k}: ${v}`).join('\n'),
    opts.button && opts.url ? `${opts.button}: ${opts.url}` : '',
    opts.outro ?? '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const rows = details
    .map(
      ([k, v]) =>
        `<tr><td style="padding:3px 14px 3px 0;color:#777;white-space:nowrap;vertical-align:top">${escape(k)}</td><td style="padding:3px 0">${escape(v)}</td></tr>`,
    )
    .join('');
  const html = `<!doctype html><html><body style="margin:0;background:#fbfaf7;font-family:system-ui,sans-serif;color:#0a0a0a">
<div style="max-width:480px;margin:32px auto;background:#fff;border:1px solid #e5e2dc;border-radius:8px;padding:28px">
<h1 style="font-family:Georgia,serif;font-size:22px;margin:0 0 14px">${escape(opts.title)}</h1>
<p style="font-size:14px;line-height:1.6;margin:0 0 18px">${escape(opts.intro)}</p>
${rows ? `<table style="font-size:13.5px;border-collapse:collapse;margin:0 0 18px">${rows}</table>` : ''}
${opts.button && opts.url ? `<a href="${escape(opts.url)}" style="display:inline-block;background:#ffc601;color:#0a0a0a;border:1px solid #0a0a0a;border-radius:4px;padding:10px 16px;font-weight:600;font-size:14px;text-decoration:none">${escape(opts.button)}</a>` : ''}
${opts.outro ? `<p style="font-size:12.5px;line-height:1.6;color:#777;margin:22px 0 0">${escape(opts.outro)}</p>` : ''}
</div></body></html>`;
  return { text, html };
}

export const buttonMail = (opts: { title: string; intro: string; button: string; url: string; outro?: string }) =>
  simpleMail(opts);
