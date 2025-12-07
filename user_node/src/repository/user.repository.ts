import type { MongoClient } from "mongodb";

export interface IAuthRepository {
    findUserByEmail(email: string): Promise<any>;
    createUser(userData: { name: string; email: string; password: string; createdAt: Date; updatedAt: Date }): Promise<any>;
}

class AuthRepository implements IAuthRepository {
    private readonly collectionName = 'users';
    private readonly dbName = 'appdb';
    constructor(private readonly mongo: MongoClient) { }

    public async findUserByEmail(email: string) {
        const usersCollection = this.mongo.db(this.dbName).collection(this.collectionName);
        return await usersCollection.findOne({ email });
    }

    public async createUser(userData: { name: string; email: string; password: string; createdAt: Date; updatedAt: Date; }) {
        const usersCollection = this.mongo.db(this.dbName).collection(this.collectionName);
        const result = await usersCollection.insertOne(userData);
        return result;
    }
}

export default AuthRepository;