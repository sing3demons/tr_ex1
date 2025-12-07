import express, { type Request, type Response } from 'express';
import { connectToMongoDb } from './db.js';
import { type Server } from 'http';
import { AuthHandler } from './controller/auth.controller.js';
import AuthRepository from './repository/user.repository.js';
import { UserService } from './service/user.service.js';
import { CustomLogger } from './logger/logger.js';
import pkg from "../package.json" with { type: "json" };
import { OtpRepository } from './repository/otp.repository.js';
import { MailService } from './service/mail.service.js';

async function main() {
    const mongo = await connectToMongoDb(process.env.MONGODB_URI || 'mongodb://localhost:27017');
    const app = express();
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    const port = process.env.PORT || 3000;

    const customLogger = new CustomLogger({
        service: process.env.SERVICE_NAME || pkg?.name || 'user_node_service',
        version: process.env.VERSION || pkg?.version || '1.0.0',
    })

    app.get('/', (req: Request, res: Response) => {
        res.send('Hello, World!');
    });

    app.get('/healthz', (req: Request, res: Response) => {
        res.json({ status: 'OK' });
    });

    const authRepository = new AuthRepository(mongo, customLogger);
    const otpRepository = new OtpRepository(mongo, customLogger);
    const notificationsService = new MailService({
        host: process.env.MAIL_HOST || 'localhost',
        port: Number(process.env.MAIL_PORT) || 1025,
        secure: false,
    }, customLogger);

    const userService = new UserService(authRepository, otpRepository, notificationsService);
    const authHandler = new AuthHandler(userService, customLogger);
    app.post('/register', authHandler.registerUser);
    app.post('/login', authHandler.loginUser);
    app.post('/loginOtp', authHandler.loginUser);

    const server = app.listen(port);
    // You can add initialization code here if needed


    const shutdown = createShutdown(server, [
        { name: 'MongoDB', close: () => mongo.close() },
    ]);
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    console.log(`Server started on port ${port}`);
}

(async () => {
    // You can add initialization code here if needed
    console.log('Starting application...');
    main().catch((error) => {
        console.error('Error during initialization:', error);
        process.exit(1);
    });
})();

interface CleanupResource {
    name: string;
    close: () => Promise<void> | void;
}

export function createShutdown(
    server: Server,
    resources: CleanupResource[] = [],
    delay: number = 10000
) {
    return async function shutdown(signal: string) {
        console.log(`\n[SHUTDOWN] Received ${signal}. Shutting down gracefully...`);

        // 1. Stop accepting new connections
        const closeServer = new Promise<void>((resolve, reject) => {
            server.close((err) => {
                if (err) {
                    console.error('[SHUTDOWN] Server close error:', err);
                    return reject(err);
                }
                console.log('[SHUTDOWN] HTTP server closed.');
                resolve();
            });
        });

        // 2. Close external resources (DB / Redis / etc.)
        const closeResources = Promise.all(
            resources.map(async (r) => {
                try {
                    console.log(`[SHUTDOWN] Closing ${r.name}...`);
                    await r.close();
                    console.log(`[SHUTDOWN] ${r.name} closed.`);
                } catch (err) {
                    console.error(`[SHUTDOWN] Failed to close ${r.name}:`, err);
                }
            })
        );

        // 3. Timeout fallback (force exit)
        const forceExit = new Promise((_res, reject) => {
            setTimeout(() => {
                reject(new Error('Shutdown timeout, forcing exit.'));
            }, delay).unref();
        });

        try {
            await Promise.race([Promise.all([closeServer, closeResources]), forceExit]);
            console.log('[SHUTDOWN] Graceful shutdown complete.');
            process.exit(0);
        } catch (err) {
            console.error('[SHUTDOWN] Forced shutdown:', err);
            process.exit(1);
        }
    };
}