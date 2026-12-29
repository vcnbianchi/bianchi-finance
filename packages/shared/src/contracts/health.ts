import { z } from 'zod';
import { isoDateTimeSchema } from '../common.js';

export const SERVICE_STATUSES = ['ok', 'degraded'] as const;
export const serviceStatusSchema = z.enum(SERVICE_STATUSES);
export type ServiceStatus = z.infer<typeof serviceStatusSchema>;

export const DEPENDENCY_STATUSES = ['up', 'down'] as const;
export const dependencyStatusSchema = z.enum(DEPENDENCY_STATUSES);
export type DependencyStatus = z.infer<typeof dependencyStatusSchema>;

export const healthResponseSchema = z.object({
  status: serviceStatusSchema,
  service: z.literal('bianchi-finance-api'),
  timestamp: isoDateTimeSchema,
  dependencies: z.object({
    database: dependencyStatusSchema,
    storage: dependencyStatusSchema,
  }),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
