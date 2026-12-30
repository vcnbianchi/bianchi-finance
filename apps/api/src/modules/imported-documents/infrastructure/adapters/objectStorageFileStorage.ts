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

export interface ObjectStorageFileStorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Optional SSE header. Leave unset for MinIO deployments without a configured KMS (Issue #37). */
  serverSideEncryption?: 'AES256' | 'aws:kms';
}

export function createObjectStorageFileStorageFromEnv(
  env: Pick<
    AppEnv,
    | 'OBJECT_STORAGE_ENDPOINT'
    | 'OBJECT_STORAGE_REGION'
    | 'OBJECT_STORAGE_BUCKET'
    | 'OBJECT_STORAGE_ACCESS_KEY_ID'
    | 'OBJECT_STORAGE_SECRET_ACCESS_KEY'
    | 'OBJECT_STORAGE_SERVER_SIDE_ENCRYPTION'
  >,
  overrides?: Partial<ObjectStorageFileStorageConfig>,
): ObjectStorageFileStorage {
  return new ObjectStorageFileStorage({
    endpoint: env.OBJECT_STORAGE_ENDPOINT,
    region: env.OBJECT_STORAGE_REGION,
    bucket: env.OBJECT_STORAGE_BUCKET,
    accessKeyId: env.OBJECT_STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.OBJECT_STORAGE_SECRET_ACCESS_KEY,
    serverSideEncryption: env.OBJECT_STORAGE_SERVER_SIDE_ENCRYPTION,
    ...overrides,
  });
}

function getStorageErrorInfo(error: unknown): {
  name?: string;
  statusCode?: number;
  hasRequestId: boolean;
} {
  if (typeof error !== 'object' || error === null) {
    return { hasRequestId: false };
  }
  const record = error as {
    name?: unknown;
    $metadata?: { httpStatusCode?: unknown; requestId?: unknown; extendedRequestId?: unknown };
  };
  return {
    name: typeof record.name === 'string' ? record.name : undefined,
    statusCode: typeof record.$metadata?.httpStatusCode === 'number' ? record.$metadata.httpStatusCode : undefined,
    hasRequestId:
      typeof record.$metadata?.requestId === 'string' || typeof record.$metadata?.extendedRequestId === 'string',
  };
}

function isNotFoundError(error: unknown): boolean {
  const { name, statusCode } = getStorageErrorInfo(error);
  return statusCode === 404 || name === 'NotFound' || name === 'NoSuchKey' || name === 'NoSuchBucket';
}

function isMissingBucketError(error: unknown): boolean {
  const { name, statusCode, hasRequestId } = getStorageErrorInfo(error);
  if (name === 'NoSuchBucket') {
    return true;
  }
  return (statusCode === 404 || name === 'NotFound') && hasRequestId;
}

function isBucketAlreadyExistsError(error: unknown): boolean {
  const { name, statusCode } = getStorageErrorInfo(error);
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

/**
 * MinIO / S3-protocol object storage adapter behind FileStoragePort (ADR-0004, Issue #37).
 * Uses `@aws-sdk/client-s3` strictly as an S3-compatible protocol client with `forcePathStyle: true`.
 */
export class ObjectStorageFileStorage implements FileStoragePort {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly serverSideEncryption?: 'AES256' | 'aws:kms';
  private bucketReadyPromise: Promise<void> | null = null;

  constructor(config: ObjectStorageFileStorageConfig) {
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
      // A clean installation before the first PDF upload has no bucket yet; an authentic MinIO/S3-protocol
      // 404/NoSuchBucket response (carrying x-amz-request-id or NoSuchBucket) proves storage is reachable
      // without side-effecting bucket creation, while a generic non-storage 404 reports down.
      return isMissingBucketError(error);
    }
  }

  public destroy(): void {
    this.client.destroy();
  }
}
