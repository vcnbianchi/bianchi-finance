import { DEFAULT_CURRENCY_CODE, formatMoneyCents, maskCurrencyInput } from '@bianchi-finance/shared';
import { Input, type InputProps } from '@fluentui/react-components';
import { MoneyRegular } from '@fluentui/react-icons';

export interface CurrencyInputProps extends Omit<InputProps, 'value' | 'onChange' | 'defaultValue'> {
  cents: number;
  currencyCode?: string;
  allowNegative?: boolean;
  onCentsChange: (nextCents: number) => void;
}

/**
 * Controlled currency input backed by integer cents with explicit ISO 4217 currencyCode
 * (compatible with React Hook Form Controller).
 */
export function CurrencyInput({
  cents,
  currencyCode = DEFAULT_CURRENCY_CODE,
  allowNegative = false,
  onCentsChange,
  contentBefore = <MoneyRegular />,
  ...rest
}: CurrencyInputProps) {
  const formattedValue = formatMoneyCents(Number.isSafeInteger(cents) ? cents : 0, currencyCode);

  return (
    <Input
      {...rest}
      inputMode="numeric"
      contentBefore={contentBefore}
      value={formattedValue}
      onChange={(_, data) => {
        const raw = allowNegative ? data.value : data.value.replace(/-/g, '');
        const masked = maskCurrencyInput(raw, currencyCode);
        onCentsChange(masked.cents);
      }}
    />
  );
}
