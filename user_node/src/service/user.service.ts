import type { IAuthRepository } from "../repository/user.repository.js";
import bcrypt from "bcryptjs";
import type { RegisterInput } from "../schema/user.schema.js";
import jwt from "jsonwebtoken";
import type { IOtpRepository } from "../repository/otp.repository.js";
import crypto from "crypto";
import type { INotification } from "./mail.service.js";

function generateOtp6Digits() {
    return crypto.randomInt(100000, 1000000).toString();
}

interface IUser {
    name: string;
    email: string;
    password: string;
    profilePicture?: string;
    createdAt: Date;
    updatedAt: Date;
}
class UserService {
    constructor(
        private readonly userRepository: IAuthRepository,
        private readonly otpRepository: IOtpRepository,
        private readonly notificationsService: INotification
    ) { }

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


    public async loginEmailOtp(email: string, otp?: string): Promise<string | boolean> {
        const user = await this.userRepository.findUserByEmail(email);
        if (!user) {
            throw new Error('User not found');
        }

        if (otp) {
            const existingOtp = await this.otpRepository.findOtpByCode(otp);
            if (!existingOtp || existingOtp.userId !== user._id.toString() || existingOtp.expiresAt < new Date()) {
                throw new Error('Invalid OTP');
            }


            const token = jwt.sign({ aud: "auth:8080", sub: user._id, email: user.email }, process.env.JWT_SECRET || "xxxxx", { expiresIn: '1h' })

            // OTP is valid, delete it after use
            await this.otpRepository.deleteOtpByCode(otp);

            return token;
        }


        // Generate OTP and send email logic goes here
        const otpCode = generateOtp6Digits();
        // await this.otpRepository.createOtp({ code: otpCode, userId: user._id, expiresAt: new Date(Date.now() + 5 * 60 * 1000) });
        // await this.notificationsService.sendMail("Your OTP Code", user.email, "Your OTP Code", `Your OTP code is: ${otpCode}. It will expire in 5 minutes.`);

        await Promise.all([
            this.otpRepository.createOtp({ code: otpCode, userId: user._id.toString(), expiresAt: new Date(Date.now() + 5 * 60 * 1000) }),
            this.notificationsService.sendMail("Your OTP Code", user.email, "Your OTP Code", `Your OTP code is: ${otpCode}. It will expire in 5 minutes.`)
        ]);


        return true;
    }
}

export { UserService };