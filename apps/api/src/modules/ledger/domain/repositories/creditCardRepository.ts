import type { CreditCard } from '../entities/creditCard.js';

export interface CreditCardRepository {
  findAllByOwner(ownerUserId: string): Promise<CreditCard[]>;
  findByIdAndOwner(id: string, ownerUserId: string): Promise<CreditCard | null>;
  create(card: CreditCard): Promise<CreditCard>;
  save(card: CreditCard): Promise<CreditCard>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
