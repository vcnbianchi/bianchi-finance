import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';

export interface UserProps {
  id?: string;
  name: string;
  email: Email;
  passwordHash: string;
  emailVerifiedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export class User {
  public readonly id: string;
  public readonly name: string;
  public readonly email: Email;
  public readonly passwordHash: string;
  public readonly emailVerifiedAt: Date | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: Required<UserProps>) {
    this.id = props.id;
    this.name = props.name;
    this.email = props.email;
    this.passwordHash = props.passwordHash;
    this.emailVerifiedAt = props.emailVerifiedAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    name: string;
    email: Email;
    passwordHash: string;
    emailVerifiedAt?: Date | null;
    now: Date;
  }): User {
    const trimmedName = input.name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      throw new ValidationError('Informe um nome com pelo menos 2 caracteres.', 'INVALID_USER_NAME');
    }
    if (!input.passwordHash.startsWith('$argon2id$')) {
      throw new ValidationError('Hash de senha inválido.', 'INVALID_PASSWORD_HASH');
    }

    return new User({
      id: '',
      name: trimmedName,
      email: input.email,
      passwordHash: input.passwordHash,
      emailVerifiedAt: input.emailVerifiedAt ?? null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: Required<UserProps>): User {
    return new User(props);
  }

  public isEmailVerified(): boolean {
    return this.emailVerifiedAt !== null;
  }
}
