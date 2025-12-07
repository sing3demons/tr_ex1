import jwt from "jsonwebtoken";
import fs from "fs";
import path from "path";
import os from "os";
class JwtService {
    private privateKey: string
    private publicKey?: string

    constructor(private readonly algorithms: jwt.Algorithm = 'RS256') {
        if (algorithms === 'RS256') {
            const privateKey = process.env.JWT_PRIVATE_KEY!.replace(/\\n/g, '\n');
            if (!privateKey) {
                path.join("");
            }
            const publicKey = process.env.JWT_PUBLIC_KEY!.replace(/\\n/g, '\n');
            if (!publicKey) {
                throw new Error('JWT_PUBLIC_KEY is not defined in environment variables');
            }
            this.privateKey = privateKey;
            this.publicKey = publicKey;
        } else {
            this.privateKey = process.env.JWT_SECRET || '';
        }
    }


}
export { JwtService };