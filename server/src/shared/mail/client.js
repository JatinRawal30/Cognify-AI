import nodemailer from 'nodemailer';
import config from '../../config/index.js';

const transport = config.mail.smtpUrl ? nodemailer.createTransport(config.mail.smtpUrl) : null;

export async function sendMail({ to, subject, text }) {
    if (!transport) {
        // local dev without SMTP: print the mail so the flow still works. Never in production: the text can hold a reset link.
        if (config.isProduction) console.error(`SMTP_URL is not set, mail "${subject}" was not sent`);
        else console.log(`[mail, not sent: SMTP_URL is empty] to ${to}: ${subject}\n${text}`);
        return;
    }
    await transport.sendMail({ from: config.mail.from, to, subject, text });
}
