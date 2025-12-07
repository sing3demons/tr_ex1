import { MaskingService, type MaskingRule } from "./masking.js";
import crypto from 'crypto';
import os from 'os';

function generateTraceId(): string {
    return crypto.randomBytes(16).toString('hex'); // 32 hex chars
}

function generateSpanId(): string {
    return crypto.randomBytes(8).toString('hex'); // 16 hex chars
}
type baseLogger = {
    log(message: string): void;
}
type LogDto = {
    level: 'info' | 'warn' | 'error';
    service: string;
    version: string;
    hostname: string;
    type: 'detail' | 'summary';
    module: string;

    sessionId: string;
    transactionId: string;
    requestId: string;
    userId?: string | undefined;

    action?: string | undefined;
    actionDescription?: string | undefined;
    subAction?: string | undefined;
    dependency?: string | undefined;

    message?: string | undefined;
    timestamp?: Date;
    responseTime?: number | undefined;
    resultCode?: string | undefined;
    resultMessage?: string | undefined;
    resultFlag?: string | undefined;
    [x: string]: string | number | Date | Record<string, any> | undefined;

    additionalSummary?: Record<string, any> | undefined;
}

interface ILogActionType {
    action: string;
    description?: string | undefined;
    subAction?: string | undefined;
}

export enum DBActionEnum {
    FIND = 'FIND',
    INSERT = 'INSERT',
    UPDATE = 'UPDATE',
    DELETE = 'DELETE',
    AGGREGATE = 'AGGREGATE',
    NONE = 'NONE'
}

export class LogAction {
    static INBOUND(description: string, subAction?: string): ILogActionType {
        return {
            action: '[INBOUND]',
            description,
            subAction
        };
    }

    static OUTBOUND(description: string, subAction?: string): ILogActionType {
        return {
            action: '[OUTBOUND]',
            description,
            subAction
        };
    }

    static DB_REQUEST(operation: DBActionEnum | string, description: string): ILogActionType {
        return {
            action: '[DB_REQUEST]',
            description,
            subAction: operation
        };
    }

    static DB_RESPONSE(operation: DBActionEnum | string, description: string): ILogActionType {
        return {
            action: '[DB_RESPONSE]',
            description,
            subAction: operation
        };
    }

    static EXCEPTION(description: string, subAction?: string): ILogActionType {
        return {
            action: '[EXCEPTION]',
            description,
            subAction
        };
    }
}

export interface LogDependencyMetadata {
    dependency?: string;
    responseTime?: number;
    resultCode?: string;
    resultFlag?: string;
}
class CustomLogger {
    private dto: Partial<LogDto> = {};
    private startTime: number | null = null;

    constructor(dto?: LogDto, private readonly masker: MaskingService = new MaskingService()) {
        this.startTime = Date.now();
        this.dto.requestId = generateSpanId() // Log ทั้งหมดใน service นี้สำหรับ request นี้
        if (dto) {
            this.dto = { ...dto };
        }

        this.dto.hostname = os.hostname();
    }
    init(dto: Omit<LogDto, 'timestamp' | 'level' | 'requestId'>) {
        this.dto = { ...this.dto, ...dto };

        if (!this.dto.transactionId) {
            this.dto.transactionId = generateSpanId() // Log ของ operation เดียว (query DB, call API)
        }
        if (!this.dto.sessionId) {
            this.dto.sessionId = generateTraceId() // Log ทั้งหมดของ user request นี้ (ทุก service)
        }
        return this;
    }

    // omit level, timestamp, service
    update<K extends Exclude<keyof LogDto, 'level' | 'timestamp' | 'service' | 'version' | 'requestId'>>(key: K, value: LogDto[K]) {
        (this.dto as LogDto)[key] = value;
        return this;
    }

    setDependencyMetadata(meta: LogDependencyMetadata) {
        if (meta.dependency) {
            (this.dto as LogDto).dependency = meta.dependency;
        }

        if (meta.responseTime) {
            (this.dto as LogDto).responseTime = meta.responseTime;
        }

        if (meta.resultCode) {
            (this.dto as LogDto).resultCode = meta.resultCode;
        }

        if (meta.resultFlag) {
            (this.dto as LogDto).resultFlag = meta.resultFlag;
        }

        return this;
    }

    setSummaryLogAdditionalInfo(key: string, value: any) {
        if (!this.dto?.additionalSummary) {
            this.dto.additionalSummary = {};
        }
        Object.defineProperty(this.dto?.additionalSummary, `${key}`, {
            enumerable: true,
            value: value,
            configurable: true
        });
        return this;
    }

    addCustomField<K extends string, V>(key: K, value: V) {
        (this.dto as any)[key] = value;
        return this;
    }


    // clone data and making new instance
    private cloneData(data: any, maskingRules?: Array<MaskingRule>): string {
        if (!data || !maskingRules) return data;

        if (maskingRules && maskingRules.length > 0) {
            // check type if object or array cloning else return data
            switch (typeof data) {
                case 'object':
                    try {
                        const obj = JSON.parse(JSON.stringify(data))
                        return this.masker.mask(obj, maskingRules);
                    } catch (error) {
                        return data;
                    }
                case 'string':
                    try {
                        const strObj = JSON.parse(data)
                        return this.masker.mask(strObj, maskingRules);
                    } catch (error) {
                        return data;
                    }
                default:
                    return data;
            }
        }
        return data
    }

    info(action: ILogActionType, data: any, maskingRules?: Array<MaskingRule>) {
        const msg = this.cloneData(data, maskingRules);
        const logDto: Partial<LogDto> = {
            ...this.dto,
            level: 'info',
            type: 'detail',
            action: action.action,
            actionDescription: action.description,
            subAction: action.subAction,
            message: msg,
            timestamp: new Date(),
        };

        // print log to console, format json one-liner
        // console.log(`${JSON.stringify(logDto)}`);
        process.stdout.write(`${JSON.stringify(logDto)}\n`);
        this.clear();
        return this;
    }
    private clear() {

        if (this.dto.responseTime) {
            this.dto.responseTime = undefined
        }
        if (this.dto.resultCode) {
            this.dto.resultCode = undefined
        }
        if (this.dto.resultFlag) {
            this.dto.resultFlag = undefined
        }
        if (this.dto.message) {
            this.dto.message = undefined
        }
        if (this.dto.action) {
            this.dto.action = undefined
        }
        if (this.dto.actionDescription) {
            this.dto.actionDescription = undefined
        }
        if (this.dto.subAction) {
            this.dto.subAction = undefined
        }
        if (this.dto.dependency) {
            this.dto.dependency = undefined
        }
    }

    flush(msg?: string) {
        const endTime = Date.now();
        const logDto: Partial<LogDto> = {
            ...this.dto,
            level: 'info',
            type: 'summary',
            resultCode: '20000',
            resultMessage: msg || 'Success',
            timestamp: new Date(),
            responseTime: endTime - (this.startTime ?? endTime),
        };

        if (this.dto.additionalSummary) {
            Object.assign(logDto, this.dto.additionalSummary);
        }

        // print log to console, format json one-liner
        // console.log(`${JSON.stringify(logDto)}`);
        process.stdout.write(`${JSON.stringify(logDto)}\n`);
        this.startTime = null

        this.dto.additionalSummary = undefined;
        this.cleanUpSummary();
    }

    cleanUpSummary() {
        const cloneDto = {
            service: this.dto.service,
            version: this.dto.version,
            hostname: this.dto.hostname,
        } as Partial<LogDto>;

        this.dto = {}
        this.dto = cloneDto
    }

    flushError(stack: any) {
        const endTime = Date.now();
        const logDto: Partial<LogDto> = {
            ...this.dto,
            level: 'info',
            type: 'summary',
            timestamp: new Date(),
            responseTime: endTime - (this.startTime ?? endTime),
        };

        if (this.dto.additionalSummary) {
            Object.assign(logDto, this.dto.additionalSummary);
        }

        console.error('Logging error stack:', stack);

        if (stack['code']) {
            const code: string = stack['code'].toString();
            logDto.resultCode = code.padEnd(5, '0').substring(0, 5);
        } else {
            logDto.resultCode = '50000';
        }
        if (stack['message']) {
            logDto.resultMessage = stack['message'];
        } else {
            logDto.resultMessage = JSON.stringify(stack);
        }

        // print log to console, format json one-liner
        // console.log(`${JSON.stringify(logDto)}`);
        process.stdout.write(`${JSON.stringify(logDto)}\n`);
        this.startTime = null

        this.dto.additionalSummary = undefined;
        this.cleanUpSummary();
    }
}

const logger = new CustomLogger();
logger.init({
    service: 'UserService',
    version: '1.0.0',
    type: 'summary',
    module: 'AuthModule',
    sessionId: 'x',
    transactionId: 'x',
});

logger.info(LogAction.INBOUND('Received user registration request'), { userEmail: "test@example.com" }, [{
    maskingField: "userEmail",
    maskingType: "email",
}]);
logger.info(LogAction.OUTBOUND('Sending welcome email'), "endpoint: /send-email")
logger.flush()