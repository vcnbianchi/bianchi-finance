import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { AppEnv } from '../../config/env.js';
import type { FileStoragePort, PutObjectInput, StoredObject } from './fileStoragePort.js';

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

function getS3ErrorInfo(error: unknown): { name?: string; statusCode?: number } {
  if (typeof error !== 'object' || error === null) {
    return {};
  }
  const record = error as {
    name?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  };
  return {
    name: typeof record.name === 'string' ? record.name : undefined,
    statusCode:
      typeof record.$metadata?.httpStatusCode === 'number'
        ? record.$metadata.httpStatusCode
        : undefined,
  };
}

function isNotFoundError(error: unknown): boolean {
  const { name, statusCode } = getS3ErrorInfo(error);
  return (
    statusCode === 404 ||
    name === 'NotFound' ||
    name === 'NoSuchKey' ||
    name === 'NoSuchBucket'
  );
}

function isBucketAlreadyExistsError(error: unknown): boolean {
  const { name, statusCode } = getS3ErrorInfo(error);
  return (
    statusCode === 409 ||
    name === 'BucketAlreadyOwnedByYou' ||
    name === 'BucketAlreadyExists'
  );
}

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

  async ensureBucket(): Promise<void> {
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
        throw error;
      }

      try {
        // S3 and MinIO buckets are created private by default (no public ACL or policy).
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      } catch (createError) {
        if (!isBucketAlreadyExistsError(createError)) {
          throw createError;
        }
      }
    }
  }

  async putObject(input: PutObjectInput): Promise<void> {
    await this.ensureBucket();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        ...(this.serverSideEncryption
          ? { ServerSideEncryption: this.serverSideEncryption }
          : {}),
      }),
    );
  }

  async getObject(key: string): Promise<StoredObject | null> {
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
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.ensureBucket();
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }

  async objectExists(key: string): Promise<boolean> {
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
      throw error;
    }
  }

  destroy(): void {
    this.client.destroy();
  }
}
