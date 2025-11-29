import { MongoClient } from 'mongodb';

export async function connectToMongoDb(uri?: string): Promise<MongoClient> {
    try {
        if (!uri) {
            throw new Error('MongoDB URI is not provided');
        }

        const client = new MongoClient(uri);
        await client.connect();
        console.log('Connected to MongoDB');
        return client

    } catch (error) {
        console.error('Failed to connect to MongoDB:', error);
        throw error
    }
}