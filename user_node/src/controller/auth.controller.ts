import type { Request, Response } from 'express';
import { z } from 'zod';
import type { UserService } from '../service/user.service.js';
import { registerSchema } from '../schema/user.schema.js';
import { LogAction, type ICustomLogger } from '../logger/logger.js';

interface IUser {
    name: string;
    email: string;
    password: string;
    createdAt: Date;
    updatedAt: Date;
}

class AuthHandler {
    constructor(private readonly userService: UserService, private readonly logger: ICustomLogger) { }
    // public async registerUser(req: Request, res: Response) {

    registerUser = async (req: Request, res: Response) => {
        const logger = this.logger.init({ module: 'Register' })
        try {
            logger.info(LogAction.INBOUND("client request"), {
                body: req.body,
                headers: req.headers,
                query: req.query
            }, [{
                maskingType: "password",
                maskingField: "body.password"
            }, {
                maskingType: "email",
                maskingField: "body.email"
            }]);
            const parsedData = registerSchema.parse(req.body);
            const result = await this.userService.registerUser(parsedData)

            logger.info(LogAction.OUTBOUND("user registered"), { message: 'User registered successfully', user: result });
            res.status(201).json({ message: 'User registered successfully', user: result });
            logger.flush()
            return
        } catch (error) {
            logger.error(LogAction.OUTBOUND("register user failed"), { result: String(error) });
            if (error instanceof z.ZodError) {
                res.status(400).json({ errors: 'validation error' });
                logger.flushError(error);
                return
            }
            res.status(500).json({ error: 'Internal server error' });
            logger.flushError(error);
            return
        }
    }

    loginUser = async (req: Request, res: Response) => {
        const logger = this.logger.init({ module: 'Login', sessionId: req.headers['x-session-id'] as string })
        res.setHeader('x-session-id', logger.sessionId());
        try {
            logger.info(LogAction.INBOUND("client request"), {
                body: req.body,
                headers: req.headers,
                query: req.query
            }, [
                {
                    maskingType: "password",
                    maskingField: "body.password"
                },
                {
                    maskingType: "email",
                    maskingField: "body.email"
                }
            ]);
            const { email, password, otp } = req.body;
            let token: string;
            if (email && !password) {
                const result = await this.userService.loginEmailOtp(email, otp);
                if (result === true) {
                    logger.info(LogAction.OUTBOUND("OTP sent"), { message: 'OTP sent to email' });
                    res.status(200).json({ message: 'OTP sent to email' });
                    logger.flush()
                    return
                } else if (typeof result === 'string') {
                    token = result;
                } else {
                    throw new Error('Invalid login attempt');
                }
            } else {
                token = await this.userService.Login(email, password);
            }

            logger.info(LogAction.OUTBOUND("user logged in"), { message: 'User logged in successfully', token });
            res.status(200).json({ accessToken: token });
            logger.flush()
            return
        } catch (error) {
            logger.error(LogAction.OUTBOUND("login user failed"), { result: String(error) });
            if (error instanceof z.ZodError) {
                res.status(400).json({ errors: 'validation error' });
                logger.flushError(error);
                return
            }
            res.status(500).json({ error: 'Internal server error' });
            logger.flushError(error);
            return
        }
    }
}

export { AuthHandler };