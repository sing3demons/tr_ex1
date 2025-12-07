import type { Collection, MongoClient } from "mongodb";
import { DBActionEnum, LogAction, type ICustomLogger } from "../logger/logger.js";
import { MaskingService, type MaskingRule } from "../logger/masking.js";

export interface IAuthRepository {
    findUserByEmail(email: string): Promise<any>;
    createUser(userData: { name: string; email: string; password: string; createdAt: Date; updatedAt: Date }): Promise<any>;
}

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

interface UserDocument extends Document {
    name: string;
    email: string;
    password: string;
    createdAt: Date;
    updatedAt: Date;
}

class AuthRepository implements IAuthRepository {
    private readonly collectionName = 'users';
    private readonly dbName = 'appdb';
    private usersCollection: Collection<Document>
    constructor(private readonly mongo: MongoClient, private readonly logger: ICustomLogger) {
        this.usersCollection = this.mongo.db(this.dbName).collection(this.collectionName);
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

    public async findUserByEmail(email: string) {
        const filter = { email };
        const maskingOptionDto: MaskingRule[] = [{ maskingType: 'email', maskingField: 'email' }];
        const cmd = `db.${this.collectionName}.findOne(${JSON.stringify(MaskingService.maskData(filter, maskingOptionDto)).replaceAll('"', '')})`
        const result = await this.trackDependency({
            name: this.collectionName,
            data: filter,
            action: DBActionEnum.READ,
            description: cmd,
            nameFunc: 'findUserByEmail',
            req_maskingOptions: maskingOptionDto,
            res_maskingOptions: [
                { maskingType: 'email', maskingField: 'result.email' },
                { maskingType: 'password', maskingField: 'result.password' }
            ]
        }, async () => this.usersCollection.findOne(filter))
        return result;
    }

    public async createUser(userData: { name: string; email: string; password: string; createdAt: Date; updatedAt: Date; }) {
        const maskingOptionDto: MaskingRule[] = [{ maskingType: 'email', maskingField: 'email' }, { maskingType: 'password', maskingField: 'password' }];
        const cmd = `db.${this.collectionName}.insertOne(${JSON.stringify(MaskingService.maskData(userData, maskingOptionDto)).replaceAll('"', '')})`
        const result = await this.trackDependency({
            name: this.collectionName,
            data: userData,
            action: DBActionEnum.CREATE,
            description: cmd,
            nameFunc: 'createUser',
            req_maskingOptions: maskingOptionDto,
            res_maskingOptions: []
        }, async () => this.usersCollection.insertOne(userData as UserDocument));
        // const usersCollection = this.mongo.db(this.dbName).collection(this.collectionName);
        // const result = await usersCollection.insertOne(userData);
        return result;
    }
}

export default AuthRepository;