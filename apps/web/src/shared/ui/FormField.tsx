import { Field, type FieldProps } from '@fluentui/react-components';
import type { FieldError } from 'react-hook-form';

export interface FormFieldProps extends Omit<FieldProps, 'validationState' | 'validationMessage'> {
  error?: FieldError;
  validationMessage?: FieldProps['validationMessage'];
  validationState?: FieldProps['validationState'];
}

/**
 * Fluent UI v9 Field wrapper wired to React Hook Form `FieldError` (ADR-0014).
 */
export function FormField({ error, validationState, validationMessage, ...rest }: FormFieldProps) {
  return (
    <Field
      {...rest}
      validationState={error ? 'error' : validationState}
      validationMessage={error?.message ?? validationMessage}
    />
  );
}
