import { createTransport } from 'nodemailer';
import type { Logger } from '../lib/logger.ts';

type Mail = { to: string; subject: string; text: string; html: string };

export type Mailer = { send: (mail: Mail) => Promise<void> };

export function createMailer({ url, from }: { url: string; from: string }, logger: Logger): Mailer {
  const transport = createTransport(url);
  return {
    async send(mail) {
      await transport.sendMail({ from, ...mail });
      logger.info({ to: mail.to, subject: mail.subject }, 'mail sent');
    },
  };
}
