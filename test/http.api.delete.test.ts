import * as http from 'http';
import { AddressInfo } from 'net';
import { HttpApi } from '../src/api/http.api';

describe('HttpApi DELETE request body', () => {
    const body = JSON.stringify({ ids: ['modèle'] });
    const contentLength = String(Buffer.byteLength(body, 'utf8'));

    it.each([
        {
            name: 'without an explicit length',
            headers: { 'Content-Type': 'application/json' },
            expectedLength: contentLength,
        },
        {
            name: 'with raw headers',
            headers: ['Host', '127.0.0.1', 'Content-Type', 'application/json'],
            expectedLength: contentLength,
        },
        {
            name: 'with an explicit length',
            headers: { 'Content-Type': 'application/json', 'cOnTeNt-LeNgTh': `0${contentLength}` },
            expectedLength: `0${contentLength}`,
        },
        {
            name: 'with chunked transfer encoding',
            headers: { 'Content-Type': 'application/json', 'TrAnSfEr-EnCoDiNg': 'chunked' },
            expectedLength: undefined,
        },
    ])('sends the complete JSON $name', async ({ headers, expectedLength }) => {
        let received: { method: string; headers: http.IncomingHttpHeaders; body: string };
        const server = http.createServer((request, response) => {
            const chunks: Buffer[] = [];
            request.on('data', (chunk: Buffer) => chunks.push(chunk));
            request.on('end', () => {
                received = {
                    method: request.method,
                    headers: request.headers,
                    body: Buffer.concat(chunks).toString('utf8'),
                };
                response.end();
            });
        });

        try {
            await new Promise<void>((resolve, reject) => {
                server.once('error', reject);
                server.listen(0, '127.0.0.1', resolve);
            });
            const { port } = server.address() as AddressInfo;
            const api = new HttpApi();
            const options = api.buildRequest({
                hostname: '127.0.0.1',
                port,
                path: '/selection',
                method: 'DELETE',
                rejectUnauthorized: true,
                headers,
            }, undefined, body);

            const response = await api.executeRequest({ ...options, agent: false });

            expect(response.statusCode).toBe(200);
            expect(received.method).toBe('DELETE');
            expect(received.body).toBe(body);
            expect(received.headers['content-length']).toBe(expectedLength);
        } finally {
            if (server.listening) {
                await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
            }
        }
    });
});
