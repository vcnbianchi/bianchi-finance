import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from '@bianchi-finance/shared';
import { Input, MessageBar, MessageBarBody, Radio, RadioGroup } from '@fluentui/react-components';
import { NumberSymbolRegular } from '@fluentui/react-icons';
import { useMemo } from 'react';
import { Controller, type Control } from 'react-hook-form';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { FormField } from '../../../shared/ui/index.js';
import { buildInstallmentPreviewText, type TransactionFormValues } from '../model/transactionFormModel.js';

interface InstallmentFieldsSectionProps {
  control: Control<TransactionFormValues>;
  cardPaymentMode: 'single' | 'installment';
  installmentsInput: string;
  amountCents: number;
}

export function InstallmentFieldsSection({
  control,
  cardPaymentMode,
  installmentsInput,
  amountCents,
}: InstallmentFieldsSectionProps) {
  const pageStyles = usePageStyles();

  const previewText = useMemo(() => {
    if (cardPaymentMode !== 'installment') return null;
    return buildInstallmentPreviewText(amountCents, Number(installmentsInput));
  }, [cardPaymentMode, amountCents, installmentsInput]);

  return (
    <>
      <Controller
        name="cardPaymentMode"
        control={control}
        render={({ field }) => (
          <FormField label="Forma de pagamento no cartão" required>
            <RadioGroup
              layout="horizontal"
              value={field.value}
              onChange={(_, data) => field.onChange(data.value as 'single' | 'installment')}
            >
              <Radio value="single" label="À vista (1x)" />
              <Radio value="installment" label="Parcelado" />
            </RadioGroup>
          </FormField>
        )}
      />

      {cardPaymentMode === 'installment' ? (
        <>
          <Controller
            name="installmentsInput"
            control={control}
            render={({ field, fieldState }) => (
              <FormField label="Número de parcelas" required error={fieldState.error}>
                <Input
                  className={pageStyles.fullWidthControl}
                  type="number"
                  min={MIN_INSTALLMENTS}
                  max={MAX_INSTALLMENTS}
                  contentBefore={<NumberSymbolRegular />}
                  value={field.value}
                  onChange={(_, data) => field.onChange(data.value)}
                />
              </FormField>
            )}
          />

          {previewText ? (
            <MessageBar intent="info">
              <MessageBarBody>{previewText}</MessageBarBody>
            </MessageBar>
          ) : null}
        </>
      ) : null}
    </>
  );
}
