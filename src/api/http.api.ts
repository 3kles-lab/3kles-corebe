import * as https from 'https';
import * as http from 'http';
import { IGenericAPI, IHttpApiResponse, IHttpExecuteRequestOption } from './IGenericAPI';
import { IHttpOptions, IParserResponse } from '../utils/index.utils';

export class HttpApi implements IGenericAPI {

	protected protocol: string = 'http';
	protected responseParser: IParserResponse;
	protected errorParser: IParserResponse;

	constructor(protocol?: string) {
		if (protocol) {
			this.protocol = protocol;
		}
	}

	// Function to create options request data
	public buildRequest(params: IHttpOptions, originDataRequest?: any, data?: string): any {
		// console.log("Parameters:", params);
		// Create options request
		if (params.protocol) {
			this.protocol = params.protocol;
		}
		const options: IHttpOptions = { ...params };
		if (data) {
			options.data = data;
		}
		return options;
	}

	// Function to execute request and manage response
	public async executeRequest(options: any, requestOption?: IHttpExecuteRequestOption): Promise<IHttpApiResponse> {
		return new Promise((resolve, reject) => {
			this.beforeExecute();

			// tslint:disable-next-line:typedef
			function callback(res) {
				if (requestOption?.responseType === 'stream') {
					resolve({ statusCode: res.statusCode, body: res, headers: res.headers });
					return;
				}

				// cumulate data
				let body = [];
				res.on('data', (chunk) => {
					body.push(chunk);
				});
				// resolve on end
				res.on('end', () => {
					try {
						body = this.processResponse(body);
					} catch (e) {
						const error = this.processError(e);
						reject({ statusCode: res.statusCode, body: error, headers: res.headers });
					}
					// reject on bad status
					if (res.statusCode < 200 || res.statusCode > 304) {
						reject({ statusCode: res.statusCode, body, headers: res.headers });
					} else {
						resolve({ statusCode: res.statusCode, body, headers: res.headers });
					}

				});
			}

			const requestOptions = { ...options, ...(requestOption?.signal && { signal: requestOption.signal }) };
			if (!requestOption?.requestStream && options.data) {
				const headers: http.RequestOptions['headers'] = requestOptions.headers;
				const headerNames = Array.isArray(headers)
					? headers.filter((_, index) => index % 2 === 0)
					: Object.keys(headers ?? {});
				const hasBodyFraming = headerNames.some((name) => {
					const lowerCaseName = name.toLowerCase();
					return lowerCaseName === 'content-length' || lowerCaseName === 'transfer-encoding';
				});
				if (!hasBodyFraming) {
					const contentLength = Buffer.byteLength(options.data, 'utf8');
					requestOptions.headers = Array.isArray(headers)
						? [...headers, 'Content-Length', String(contentLength)]
						: { ...headers, 'Content-Length': contentLength };
				}
			}

			let req;
			if (this.protocol === 'https') {
				req = https.request(requestOptions, callback.bind(this)).on('error', (err) => {
					console.error(err);
					reject({ statusCode: 500, body: err, headers: {} });
				});
			} else {
				req = http.request(requestOptions, callback.bind(this)).on('error', (err) => {
					console.error(err);
					reject({ statusCode: 500, body: err, headers: {} });
				});
			}
			if (requestOption?.requestStream) {
				requestOption.requestStream.once('error', (err) => req.destroy(err));
				requestOption.requestStream.pipe(req);
			} else if (options.data) {
				req.write(options.data);
				req.end();
			} else {
				req.end();
			}
		});
		this.afterExecute();
	}

	public processResponse(response: any): any {
		if (response.length) {
			return (this.responseParser) ? this.responseParser.parseResponse(response) : response;
		}
	}

	public processError(error: any): any {
		try {
			return (this.errorParser) ? this.errorParser.parseResponse(error) : error;
		} catch (err) {
			return err;
		}

	}

	public beforeExecute(): void {
		// console.log("Before execute");
		return;
	}
	public afterExecute(): void {
		// console.log("After execute");
		return;
	}

	public setResponseParser(parser: IParserResponse): void {
		this.responseParser = parser;
	}

	public setErrorParser(parser: IParserResponse): void {
		this.errorParser = parser;
	}
}
