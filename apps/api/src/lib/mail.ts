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

/** Correo sencillo con un botón. */
export function buttonMail(opts: { title: string; intro: string; button: string; url: string; outro?: string }) {
  const text = `${opts.intro}\n\n${opts.button}: ${opts.url}\n\n${opts.outro ?? ''}`.trim();
  const html = `<!doctype html><html><body style="margin:0;background:#fbfaf7;font-family:system-ui,sans-serif;color:#0a0a0a">
<div style="max-width:480px;margin:32px auto;background:#fff;border:1px solid #e5e2dc;border-radius:8px;padding:28px">
<h1 style="font-family:Georgia,serif;font-size:22px;margin:0 0 14px">${escape(opts.title)}</h1>
<p style="font-size:14px;line-height:1.6;margin:0 0 22px">${escape(opts.intro)}</p>
<a href="${escape(opts.url)}" style="display:inline-block;background:#ffc601;color:#0a0a0a;border:1px solid #0a0a0a;border-radius:4px;padding:10px 16px;font-weight:600;font-size:14px;text-decoration:none">${escape(opts.button)}</a>
${opts.outro ? `<p style="font-size:12.5px;line-height:1.6;color:#777;margin:22px 0 0">${escape(opts.outro)}</p>` : ''}
</div></body></html>`;
  return { text, html };
}
