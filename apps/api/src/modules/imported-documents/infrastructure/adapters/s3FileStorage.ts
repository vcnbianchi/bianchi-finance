import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { AppEnv } from '../../../../config/env.js';
import { ERROR_CODES, ExternalServiceError } from '../../../../shared/domain/errors/domainError.js';
import type { FileStoragePort, PutObjectInput, StoredObject } from '../../application/ports/fileStoragePort.js';

export interface S3FileStorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  serverSideEncryption?: 'AES256' | 'aws:kms';
}

export function createS3FileStorageFromEnv(
  env: Pick<
    AppEnv,
    | 'S3_ENDPOINT'
    | 'S3_REGION'
    | 'S3_BUCKET'
    | 'S3_ACCESS_KEY_ID'
    | 'S3_SECRET_ACCESS_KEY'
    | 'S3_SERVER_SIDE_ENCRYPTION'
  >,
  overrides?: Partial<S3FileStorageConfig>,
): S3FileStorage {
  return new S3FileStorage({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    serverSideEncryption: env.S3_SERVER_SIDE_ENCRYPTION,
    ...overrides,
  });
}

function getS3ErrorInfo(error: unknown): {
  name?: string;
  statusCode?: number;
  hasS3RequestId: boolean;
} {
  if (typeof error !== 'object' || error === null) {
    return { hasS3RequestId: false };
  }
  const record = error as {
    name?: unknown;
    $metadata?: { httpStatusCode?: unknown; requestId?: unknown; extendedRequestId?: unknown };
  };
  return {
    name: typeof record.name === 'string' ? record.name : undefined,
    statusCode: typeof record.$metadata?.httpStatusCode === 'number' ? record.$metadata.httpStatusCode : undefined,
    hasS3RequestId:
      typeof record.$metadata?.requestId === 'string' || typeof record.$metadata?.extendedRequestId === 'string',
  };
}

function isNotFoundError(error: unknown): boolean {
  const { name, statusCode } = getS3ErrorInfo(error);
  return statusCode === 404 || name === 'NotFound' || name === 'NoSuchKey' || name === 'NoSuchBucket';
}

function isS3MissingBucketError(error: unknown): boolean {
  const { name, statusCode, hasS3RequestId } = getS3ErrorInfo(error);
  if (name === 'NoSuchBucket') {
    return true;
  }
  return (statusCode === 404 || name === 'NotFound') && hasS3RequestId;
}

function isBucketAlreadyExistsError(error: unknown): boolean {
  const { name, statusCode } = getS3ErrorInfo(error);
  return statusCode === 409 || name === 'BucketAlreadyOwnedByYou' || name === 'BucketAlreadyExists';
}

function toStorageUnavailableError(error: unknown): ExternalServiceError {
  if (error instanceof ExternalServiceError) {
    return error;
  }
  return new ExternalServiceError(
    'Serviço de armazenamento temporariamente indisponível. Tente novamente em instantes.',
    ERROR_CODES.EXTERNAL_SERVICE_ERROR,
    503,
    undefined,
    error,
  );
}

const STORAGE_HEALTHCHECK_TIMEOUT_MS = 3_000;

export class S3FileStorage implements FileStoragePort {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly serverSideEncryption?: 'AES256' | 'aws:kms';
  private bucketReadyPromise: Promise<void> | null = null;

  constructor(config: S3FileStorageConfig) {
    this.bucket = config.bucket;
    this.serverSideEncryption = config.serverSideEncryption;
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  public async ensureBucket(): Promise<void> {
    if (!this.bucketReadyPromise) {
      this.bucketReadyPromise = this.ensureBucketOnce().catch((error) => {
        this.bucketReadyPromise = null;
        throw error;
      });
    }
    await this.bucketReadyPromise;
  }

  private async ensureBucketOnce(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (!isNotFoundError(error)) {
        throw toStorageUnavailableError(error);
      }

      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      } catch (createError) {
        if (!isBucketAlreadyExistsError(createError)) {
          throw toStorageUnavailableError(createError);
        }
      }
    }
  }

  public async putObject(input: PutObjectInput): Promise<void> {
    await this.ensureBucket();
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          ...(this.serverSideEncryption ? { ServerSideEncryption: this.serverSideEncryption } : {}),
        }),
      );
    } catch (error) {
      throw toStorageUnavailableError(error);
    }
  }

  public async getObject(key: string): Promise<StoredObject | null> {
    await this.ensureBucket();
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      if (!response.Body) {
        return null;
      }
      const bytes = await response.Body.transformToByteArray();
      const body = Buffer.from(bytes);
      return {
        body,
        contentType: response.ContentType ?? 'application/octet-stream',
        contentLength: body.length,
      };
    } catch (error) {
      if (isNotFoundError(error)) {
        return null;
      }
      throw toStorageUnavailableError(error);
    }
  }

  public async deleteObject(key: string): Promise<void> {
    await this.ensureBucket();
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
    } catch (error) {
      throw toStorageUnavailableError(error);
    }
  }

  public async objectExists(key: string): Promise<boolean> {
    await this.ensureBucket();
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      return true;
    } catch (error) {
      if (isNotFoundError(error)) {
        return false;
      }
      throw toStorageUnavailableError(error);
    }
  }

  public async checkHealth(timeoutMs: number = STORAGE_HEALTHCHECK_TIMEOUT_MS): Promise<boolean> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }), {
        abortSignal: AbortSignal.timeout(timeoutMs),
      });
      return true;
    } catch (error) {
      // A clean installation before the first PDF upload has no bucket yet; an authentic S3/MinIO
      // 404/NoSuchBucket response (carrying x-amz-request-id or NoSuchBucket) proves storage is reachable
      // without side-effecting bucket creation, while a generic non-S3 404 reports down.
      return isS3MissingBucketError(error);
    }
  }

  public destroy(): void {
    this.client.destroy();
  }
}
