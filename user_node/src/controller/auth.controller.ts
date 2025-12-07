import type { Request, Response } from 'express';
import { MongoClient } from 'mongodb';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { IAuthRepository } from '../repository/user.repository.js';
import type { UserService } from '../service/user.service.js';
import { registerSchema } from '../schema/user.schema.js';

interface IUser {
    name: string;
    email: string;
    password: string;
    createdAt: Date;
    updatedAt: Date;
}



class AuthHandler {
    constructor(private readonly userService: UserService) { }
    public async registerUser(req: Request, res: Response) {
        try {
            const parsedData = registerSchema.parse(req.body);
            const result = await this.userService.registerUser(parsedData)

            return res.status(201).json({ message: 'User registered successfully', user: result });

        } catch (error) {
            console.error('Error registering user:', error);
            if (error instanceof z.ZodError) {
                return res.status(400).json({ errors: error.message });
            }
            res.status(500).json({ error: 'Internal server error' });
        }
    }
}

export { AuthHandler };