import type { Collection, MongoClient } from "mongodb";
import { DBActionEnum, LogAction, type ICustomLogger } from "../logger/logger.js";
import type { MaskingRule } from "../logger/masking.js";

export interface IOtpRepository {
    createOtp(otpData: OtpModel): Promise<OtpModel>;
    findOtpByCode(code: string): Promise<OtpModel | null>;
    deleteOtpByCode(code: string): Promise<any>;
}

interface OtpModel {
    id?: string
    code: string;
    userId: string;
    expiresAt: Date;
    createdAt?: Date;
};


type TTrackDependency = {
    target?: string;
    name: string;
    description?: string;
    data: string | Record<string, any>;
    duration?: number;
    resultCode?: number;
    success?: boolean;
    dependencyTypeName?: string;
    action: keyof typeof DBActionEnum;
    nameFunc: string;
    req_maskingOptions?: MaskingRule[];
    res_maskingOptions?: MaskingRule[];
}

class OtpRepository implements IOtpRepository {
    private readonly collectionName = 'otps';
    private readonly dbName = 'appdb';
    private otpsCollection: Collection<OtpModel>
    constructor(private readonly mongo: MongoClient, private readonly logger: ICustomLogger) {
        this.otpsCollection = this.mongo.db(this.dbName).collection(this.collectionName);
        mongo.db(this.dbName).collection(this.collectionName).createIndex({ "code": 1 }, { unique: true });
        mongo.db(this.dbName).collection(this.collectionName).createIndex({ "expiresAt": 1 }, { expireAfterSeconds: 0 });
    }

    private async trackDependency<T extends (...args: any) => any>(
        option: TTrackDependency,
        dbQueryFunc: T,
    ) {
        const start = performance.now();
        this.logger
            .setDependencyMetadata({ dependency: option.name })
            .debug(LogAction.DB_REQUEST(option.action, option.description || option.nameFunc), option.data, option?.req_maskingOptions);

        const result = await dbQueryFunc();

        this.logger.setDependencyMetadata({
            dependency: option.name,
            responseTime: performance.now() - start,
        }).info(LogAction.DB_RESPONSE(option.action, `${option.nameFunc} -> ${this.dbName}`), { result }, option?.res_maskingOptions)

        this.logger.update("userId", result?.insertedId || result?._id || undefined);
        return result as ReturnType<typeof dbQueryFunc>
    }

    async createOtp(otpData: OtpModel): Promise<OtpModel> {
        otpData.createdAt = new Date();

        const cmd = `db.${this.collectionName}.insertOne(${JSON.stringify(otpData).replaceAll('"', '')})`;
        const result = await this.trackDependency({
            name: "insertOne",
            action: DBActionEnum.CREATE,
            nameFunc: "createOtp",
            data: otpData,
            description: cmd,
        }, () => this.otpsCollection.insertOne(otpData));
        return { id: result.insertedId.toString(), ...otpData };
    }

    async findOtpByCode(code: string): Promise<OtpModel | null> {

        const cmd = `db.${this.collectionName}.findOne({ code: '${code}' })`;
        const result = await this.trackDependency({
            name: "findOne",
            action: DBActionEnum.READ,
            nameFunc: "findOtpByCode",
            data: { code },
            description: cmd,
        }, () => this.otpsCollection.findOne({ code }));


        if (!result) return null;
        return { ...result, id: result._id.toString() };
    }

    async deleteOtpByCode(code: string): Promise<any> {
        const cmd = `db.${this.collectionName}.deleteOne({ code: '${code}' })`;
        return await this.trackDependency({
            name: "deleteOne",
            action: DBActionEnum.DELETE,
            nameFunc: "deleteOtpByCode",
            data: { code },
            description: cmd,
        }, () => this.otpsCollection.deleteOne({ code }));
    }
}

export { OtpRepository, type OtpModel };