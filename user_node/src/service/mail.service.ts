import nodemailer, { type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport/index.js';
import { LogAction, type ICustomLogger } from '../logger/logger.js';

export interface INotification {
    sendMail(from: string, to: string, subject: string, text: string): Promise<any>;
}

export type MailConfig = {
    host: string;
    port: number;
    secure: boolean;
    auth?: {
        user: string;
        pass: string;
    }
}

// const transporter = nodemailer.createTransport({
//     host: "smtp.ethereal.email",
//     port: 587,
//     secure: false, // true for 465, false for other ports
//     auth: {
//         user: "maddison53@ethereal.email",
//         pass: "jn7jnAPss4f63QBp6D",
//     },
// });


export class MailService implements INotification {
    private transporter: Transporter<SMTPTransport.SentMessageInfo, SMTPTransport.Options>
    constructor(config: MailConfig, private readonly logger: ICustomLogger) {
        this.transporter = nodemailer.createTransport(config);
    }

    async sendMail(from: string, to: string, subject: string, text: string) {
        this.logger.debug(LogAction.EXTERNAL_API_REQUEST("Send Mail"), { from, to, subject, text }, [{
            maskingType: "email",
            maskingField: "to"
        }]);

        const result = await this.transporter.sendMail({
            from,
            to,
            subject,
            text
        })

        this.logger.info(LogAction.EXTERNAL_API_RESPONSE("Mail Sent"), { result });
        return result;
    }
}





// (async () => {
//     const mailTransporter = new MailService({
//         host: "localhost",
//         port: 1025,
//         secure: false, // true for 465, false for other ports
//     })
//     const info = await mailTransporter.sendMail("from@example.com", "to@example.com", "Subject", "Email body text")
//     console.log("Message sent: %s", info.messageId);
// })();