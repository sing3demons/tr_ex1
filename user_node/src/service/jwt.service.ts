import jwt, { type SignOptions } from "jsonwebtoken";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface JWK {
    kty: string;
    use?: string;
    kid?: string;
    alg?: string;
    n?: string;  // RSA modulus
    e?: string;  // RSA exponent
    k?: string;  // Symmetric key (for oct)
}

interface JWKS {
    keys: JWK[];
}

interface JWEHeader {
    alg: string;      // Key encryption algorithm (e.g., RSA-OAEP, RSA-OAEP-256)
    enc: string;      // Content encryption algorithm (e.g., A256GCM, A128CBC-HS256)
    typ?: string;
    kid?: string;
    [key: string]: unknown;
}

interface DecodedJWE {
    header: JWEHeader;
    encryptedKey: string;
    iv: string;
    ciphertext: string;
    tag: string;
}

interface TokenPayload {
    sub: string;
    [key: string]: unknown;
}

interface TokenHeader {
    alg: string;
    typ?: string;
    [key: string]: unknown;
}

interface DecodedToken<T = TokenPayload> {
    header: TokenHeader;
    payload: T;
    signature: string;
}

class JwtService {
    private privateKey: string;
    private publicKey?: string;

    private readKeyFromFile(filePath: string): string {
        try {
            const absolutePath = path.isAbsolute(filePath)
                ? filePath
                : path.resolve(__dirname, '..', '..', filePath);
            return fs.readFileSync(absolutePath, "utf8");
        } catch (error) {
            throw new Error(`Failed to read key from file ${filePath}: ${error}`);
        }
    }

    private base64UrlDecode(input: string = ''): string {
        input = input.replace(/-/g, "+").replace(/_/g, "/");
        const pad = input.length % 4;
        if (pad) {
            input += "=".repeat(4 - pad);
        }
        return Buffer.from(input, "base64").toString("utf8");
    }

    constructor(private readonly algorithm: jwt.Algorithm = 'RS256') {
        if (algorithm === 'RS256') {
            const envPrivateKey = process.env.JWT_PRIVATE_KEY
                ? this.base64UrlDecode(process.env.JWT_PRIVATE_KEY)
                : "";
            this.privateKey = envPrivateKey || this.readKeyFromFile("keys/private.key");

            const envPublicKey = process.env.JWT_PUBLIC_KEY
                ? this.base64UrlDecode(process.env.JWT_PUBLIC_KEY)
                : "";
            this.publicKey = envPublicKey || this.readKeyFromFile("keys/public.key");
        } else {
            const secret = process.env.JWT_SECRET;
            if (!secret) {
                throw new Error("JWT_SECRET environment variable is required for symmetric algorithms");
            }
            this.privateKey = secret;
        }
    }

    sign(payload: TokenPayload, options?: Omit<SignOptions, 'algorithm'>): string {
        return jwt.sign(payload, this.privateKey, {
            algorithm: this.algorithm,
            expiresIn: '1h',
            ...options,
        });
    }

    verify<T = TokenPayload>(token: string): T {
        const key = this.algorithm === 'RS256' ? this.publicKey! : this.privateKey;
        return jwt.verify(token, key, {
            algorithms: [this.algorithm],
        }) as T;
    }

    decode<T = TokenPayload>(token: string): T | null {
        return jwt.decode(token) as T | null;
    }

    /**
     * สร้าง JWT token จาก header, payload และ sign ด้วย private key
     */
    generateToken(payload: TokenPayload, customHeader?: Partial<TokenHeader>): string {
        const header: TokenHeader = {
            alg: this.algorithm,
            typ: 'JWT',
            ...customHeader,
        };

        const headerB64 = this.base64UrlEncode(JSON.stringify(header));
        const payloadB64 = this.base64UrlEncode(JSON.stringify(payload));

        const signatureInput = `${headerB64}.${payloadB64}`;
        const signature = this.createSignature(signatureInput);

        return `${headerB64}.${payloadB64}.${signature}`;
    }

    private base64UrlEncode(input: string): string {
        return Buffer.from(input, 'utf8')
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');
    }

    private createSignature(input: string): string {
        if (this.algorithm === 'RS256') {
            const sign = crypto.createSign('RSA-SHA256');
            sign.update(input);
            return sign.sign(this.privateKey, 'base64')
                .replace(/\+/g, '-')
                .replace(/\//g, '_')
                .replace(/=+$/, '');
        } else {
            // HMAC for HS256, HS384, HS512
            const hmacAlg = this.algorithm.replace('HS', 'sha');
            const hmac = crypto.createHmac(hmacAlg, this.privateKey);
            hmac.update(input);
            return hmac.digest('base64')
                .replace(/\+/g, '-')
                .replace(/\//g, '_')
                .replace(/=+$/, '');
        }
    }

    /**
     * แยก token ออกเป็น header, payload, signature
     */
    decodeComplete<T = TokenPayload>(token: string): DecodedToken<T> | null {
        const parts = token.split('.');
        if (parts.length !== 3) {
            return null;
        }

        const [headerB64, payloadB64, signature] = parts;

        try {
            const header = JSON.parse(this.base64UrlDecode(headerB64)) as TokenHeader;
            const payload = JSON.parse(this.base64UrlDecode(payloadB64)) as T;

            return {
                header,
                payload,
                signature: signature || '',
            };
        } catch {
            return null;
        }
    }

    /**
     * สร้าง JWK (JSON Web Key) จาก public key
     * @param kid - Key ID (optional)
     */
    generateJWK(kid?: string): JWK {
        if (this.algorithm !== 'RS256' || !this.publicKey) {
            throw new Error('generateJWK is only supported for RS256 algorithm with public key');
        }

        const publicKeyObj = crypto.createPublicKey(this.publicKey);
        const jwk = publicKeyObj.export({ format: 'jwk' });

        return {
            kty: jwk.kty as string,
            use: 'sig',
            kid: kid || crypto.randomUUID(),
            alg: this.algorithm,
            n: jwk.n as string,
            e: jwk.e as string,
        };
    }

    /**
     * สร้าง JWKS (JSON Web Key Set) จาก public key
     * @param kid - Key ID (optional)
     */
    generateJWKS(kid?: string): JWKS {
        return {
            keys: [this.generateJWK(kid)],
        };
    }

    /**
     * สร้าง JWE (JSON Web Encryption) token
     * @param payload - ข้อมูลที่ต้องการเข้ารหัส
     * @param publicKey - Public key สำหรับเข้ารหัส (optional, ใช้ this.publicKey ถ้าไม่ระบุ)
     */
    generateJWE(payload: object | string, publicKey?: string): string {
        const key = publicKey || this.publicKey;
        if (!key) {
            throw new Error('Public key is required for JWE encryption');
        }

        const header: JWEHeader = {
            alg: 'RSA-OAEP-256',
            enc: 'A256GCM',
            typ: 'JWE',
        };

        // 1. Encode header
        const headerB64 = this.base64UrlEncode(JSON.stringify(header));

        // 2. Generate Content Encryption Key (CEK) - 256 bits for A256GCM
        const cek = crypto.randomBytes(32);

        // 3. Encrypt CEK with RSA-OAEP-256
        const publicKeyObj = crypto.createPublicKey(key);
        const encryptedKey = crypto.publicEncrypt(
            {
                key: publicKeyObj,
                oaepHash: 'sha256',
                padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
            },
            cek
        );
        const encryptedKeyB64 = this.base64UrlEncodeBuffer(encryptedKey);

        // 4. Generate IV (96 bits for GCM)
        const iv = crypto.randomBytes(12);
        const ivB64 = this.base64UrlEncodeBuffer(iv);

        // 5. Encrypt payload with AES-256-GCM
        const plaintext = typeof payload === 'string' ? payload : JSON.stringify(payload);
        const aad = Buffer.from(headerB64, 'ascii');

        const cipher = crypto.createCipheriv('aes-256-gcm', cek, iv);
        cipher.setAAD(aad);

        const ciphertext = Buffer.concat([
            cipher.update(plaintext, 'utf8'),
            cipher.final(),
        ]);
        const tag = cipher.getAuthTag();

        const ciphertextB64 = this.base64UrlEncodeBuffer(ciphertext);
        const tagB64 = this.base64UrlEncodeBuffer(tag);

        // 6. Return JWE compact serialization
        return `${headerB64}.${encryptedKeyB64}.${ivB64}.${ciphertextB64}.${tagB64}`;
    }

    /**
     * ถอดรหัส JWE token
     * @param jwe - JWE token string
     * @param privateKey - Private key สำหรับถอดรหัส (optional, ใช้ this.privateKey ถ้าไม่ระบุ)
     */
    decryptJWE<T = object>(jwe: string, privateKey?: string): T {
        const key = privateKey || this.privateKey;
        if (!key) {
            throw new Error('Private key is required for JWE decryption');
        }

        const parts = jwe.split('.');
        if (parts.length !== 5) {
            throw new Error('Invalid JWE format: expected 5 parts');
        }

        const [headerB64, encryptedKeyB64, ivB64, ciphertextB64, tagB64] = parts as [string, string, string, string, string];

        // 1. Decode and validate header
        const header = JSON.parse(this.base64UrlDecode(headerB64)) as JWEHeader;
        if (header.alg !== 'RSA-OAEP-256' || header.enc !== 'A256GCM') {
            throw new Error(`Unsupported JWE algorithm: ${header.alg}/${header.enc}`);
        }

        // 2. Decrypt CEK with RSA-OAEP-256
        const encryptedKey = this.base64UrlDecodeBuffer(encryptedKeyB64);
        const privateKeyObj = crypto.createPrivateKey(key);
        const cek = crypto.privateDecrypt(
            {
                key: privateKeyObj,
                oaepHash: 'sha256',
                padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
            },
            encryptedKey
        );

        // 3. Decode IV, ciphertext, and tag
        const iv = this.base64UrlDecodeBuffer(ivB64);
        const ciphertext = this.base64UrlDecodeBuffer(ciphertextB64);
        const tag = this.base64UrlDecodeBuffer(tagB64);

        // 4. Decrypt with AES-256-GCM
        const aad = Buffer.from(headerB64, 'ascii');
        const decipher = crypto.createDecipheriv('aes-256-gcm', cek, iv);
        decipher.setAAD(aad);
        decipher.setAuthTag(tag);

        const plaintext = Buffer.concat([
            decipher.update(ciphertext),
            decipher.final(),
        ]).toString('utf8');

        return JSON.parse(plaintext) as T;
    }

    /**
     * แยก JWE token ออกเป็นส่วนๆ (ไม่ถอดรหัส)
     */
    decodeJWE(jwe: string): DecodedJWE | null {
        const parts = jwe.split('.');
        if (parts.length !== 5) {
            return null;
        }

        const [headerB64, encryptedKey, iv, ciphertext, tag] = parts as [string, string, string, string, string];

        try {
            const header = JSON.parse(this.base64UrlDecode(headerB64)) as JWEHeader;

            return {
                header,
                encryptedKey,
                iv,
                ciphertext,
                tag,
            };
        } catch {
            return null;
        }
    }

    private base64UrlEncodeBuffer(buffer: Buffer): string {
        return buffer
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');
    }

    private base64UrlDecodeBuffer(input: string): Buffer {
        input = input.replace(/-/g, '+').replace(/_/g, '/');
        const pad = input.length % 4;
        if (pad) {
            input += '='.repeat(4 - pad);
        }
        return Buffer.from(input, 'base64');
    }
}

export { JwtService, type TokenPayload, type TokenHeader, type DecodedToken, type JWK, type JWKS, type JWEHeader, type DecodedJWE };