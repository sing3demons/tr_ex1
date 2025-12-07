import type { IAuthRepository } from "../repository/user.repository.js";
import bcrypt from "bcryptjs";
import type { RegisterInput } from "../schema/user.schema.js";
import jwt from "jsonwebtoken";

interface IUser {
    name: string;
    email: string;
    password: string;
    createdAt: Date;
    updatedAt: Date;
}
class UserService {
    constructor(private readonly userRepository: IAuthRepository) { }

    public async registerUser(body: RegisterInput) {
        const existingUser = await this.userRepository.findUserByEmail(body.email);
        if (existingUser) {
            throw new Error('User with this email already exists');
        }

        const hashedPassword = await bcrypt.hash(body.password, 14);

        const newUser: IUser = {
            name: body.name,
            email: body.email,
            password: hashedPassword, // In real applications, hash the password before storing
            createdAt: new Date(),
            updatedAt: new Date(),
        };


        const result = await this.userRepository.createUser(newUser);

        return result;
    }

    public async Login(email: string, password: string) {
        const user = await this.userRepository.findUserByEmail(email);
        if (!user) {
            throw new Error('User not found');
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            throw new Error('Invalid password');
        }


        const token = jwt.sign({ aud: "auth:8080", sub: user._id, email: user.email }, process.env.JWT_SECRET || "xxxxx", { expiresIn: '1h' })

        return token;
    }
}

export { UserService };