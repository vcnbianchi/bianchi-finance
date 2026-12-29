export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface StoredObject {
  body: Buffer;
  contentType: string;
  contentLength: number;
}

export interface FileStoragePort {
  putObject(input: PutObjectInput): Promise<void>;
  getObject(key: string): Promise<StoredObject | null>;
  deleteObject(key: string): Promise<void>;
  objectExists(key: string): Promise<boolean>;
  checkHealth?(): Promise<boolean>;
  destroy?(): void;
}
