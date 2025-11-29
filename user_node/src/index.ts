import express, { type Request, type Response } from 'express';

const app = express();
const port = 3000;

app.get('/', (req: Request, res: Response) => {
    res.send('Hello, World!');
});

app.get('/healthz', (req: Request, res: Response) => {
    res.json({ status: 'OK' });
});

app.listen(port, () => {
    console.log(`Server is running at http://localhost:${port}`);
});