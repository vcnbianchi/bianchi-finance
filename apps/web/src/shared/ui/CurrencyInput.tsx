import { formatCentsBrl, maskBrlCurrencyInput } from '@bianchi-finance/shared';
import { Input, type InputProps } from '@fluentui/react-components';
import { MoneyRegular } from '@fluentui/react-icons';

export interface CurrencyInputProps extends Omit<InputProps, 'value' | 'onChange' | 'defaultValue'> {
  cents: number;
  allowNegative?: boolean;
  onCentsChange: (nextCents: number) => void;
}

/**
 * Controlled BRL currency input backed by integer cents (compatible with React Hook Form Controller).
 */
export function CurrencyInput({
  cents,
  allowNegative = false,
  onCentsChange,
  contentBefore = <MoneyRegular />,
  ...rest
}: CurrencyInputProps) {
  const formattedValue = formatCentsBrl(Number.isSafeInteger(cents) ? cents : 0);

  return (
    <Input
      {...rest}
      inputMode="numeric"
      contentBefore={contentBefore}
      value={formattedValue}
      onChange={(_, data) => {
        const raw = allowNegative ? data.value : data.value.replace(/-/g, '');
        const masked = maskBrlCurrencyInput(raw);
        onCentsChange(masked.cents);
      }}
    />
  );
}
