import * as express from 'express';
import request = require('supertest');
import { AbstractGenericService, GenericController, GenericRouter, ICallbackResponse, ServiceResponse } from '../src';

class CallbackService extends AbstractGenericService {
    constructor(private readonly response: ICallbackResponse) {
        super({ callback: { method: 'POST', path: '/callback' } });
    }

    public async execute(): Promise<ServiceResponse> {
        return this.response;
    }
}

function createApp(response: ICallbackResponse): express.Application {
    const app = express();
    const controller = new GenericController(new CallbackService(response));
    app.use(new GenericRouter(controller, { parser: false }).router);
    return app;
}

describe('GenericController callback responses', () => {
    it('lets an asynchronous callback read the request and write the response', async () => {
        const callback = jest.fn(async (req: express.Request, res: express.Response) => {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
                chunks.push(chunk);
            }
            res.status(201).send(Buffer.concat(chunks).toString('utf8'));
        });
        const app = createApp({
            type: 'callback',
            callback,
            headers: { 'x-service': 'callback' },
            cookies: [{ action: 'set', name: 'session', value: 'test' }],
        });

        const body = 'grant_type=authorization_code';
        const result = await request(app)
            .post('/callback')
            .type('form')
            .send(body)
            .expect(201, body)
            .expect('x-service', 'callback');

        expect(result.headers['set-cookie']).toEqual(['session=test; Path=/']);
        expect(callback).toHaveBeenCalledTimes(1);
    });

    it('supports a callback that writes the response synchronously', async () => {
        const app = createApp({
            type: 'callback',
            callback: (_req, res) => {
                res.status(204).end();
            },
        });

        await request(app).post('/callback').expect(204);
    });

    it('forwards a rejected callback to the Express error handler', async () => {
        const failure = new Error('callback failed');
        const app = createApp({
            type: 'callback',
            callback: () => Promise.reject(failure),
        });
        const handleError = jest.fn(
            (error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
                res.status(503).json({ message: error.message });
            },
        );
        app.use(handleError);

        await request(app).post('/callback').expect(503, { message: 'callback failed' });
        expect(handleError).toHaveBeenCalledTimes(1);
        expect(handleError.mock.calls[0][0]).toBe(failure);
    });
});
