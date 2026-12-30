import {
  CARD_BRANDS,
  CARD_BRAND_LABELS,
  cardBrandSchema,
  type CardBrand,
  type CreditCardDto,
} from '@bianchi-finance/shared';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { CalendarRegular, CheckmarkRegular, DismissRegular, PaymentRegular } from '@fluentui/react-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { CardBrandLogo } from '../../../shared/ui/index.js';
import { useCreateCreditCardMutation, useUpdateCreditCardMutation } from '../hooks/useCreditCards.js';

const dayFieldSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      const parsed = Number(val);
      return val.length > 0 && Number.isInteger(parsed) && parsed >= 1 && parsed <= 31;
    },
    { message: 'Informe um dia válido entre 1 e 31.' },
  );

const creditCardFormSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100, 'Máximo de 100 caracteres.'),
  brand: cardBrandSchema,
  closingDay: dayFieldSchema,
  dueDay: dayFieldSchema,
});

type CreditCardFormValues = z.infer<typeof creditCardFormSchema>;

const useStyles = makeStyles({
  dialogCompact: {
    maxWidth: '520px',
  },
  optionRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
});

interface CreditCardFormDialogProps {
  open: boolean;
  editingCard: CreditCardDto | null;
  onClose: () => void;
}

export function CreditCardFormDialog({ open, editingCard, onClose }: CreditCardFormDialogProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { showSuccess } = useAppToast();
  const createMutation = useCreateCreditCardMutation();
  const updateMutation = useUpdateCreditCardMutation();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<CreditCardFormValues>({
    resolver: zodResolver(creditCardFormSchema),
    defaultValues: {
      name: '',
      brand: 'mastercard',
      closingDay: '10',
      dueDay: '20',
    },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    if (editingCard) {
      form.reset({
        name: editingCard.name,
        brand: editingCard.brand,
        closingDay: String(editingCard.closingDay),
        dueDay: String(editingCard.dueDay),
      });
    } else {
      form.reset({
        name: '',
        brand: 'mastercard',
        closingDay: '10',
        dueDay: '20',
      });
    }
  }, [open, editingCard, form]);

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const payload = {
      name: values.name.trim(),
      brand: values.brand,
      closingDay: Number(values.closingDay),
      dueDay: Number(values.dueDay),
    };

    try {
      if (editingCard) {
        await updateMutation.mutateAsync({ id: editingCard.id, payload });
        showSuccess(`Cartão "${payload.name}" atualizado.`);
      } else {
        await createMutation.mutateAsync(payload);
        showSuccess(`Cartão "${payload.name}" criado.`);
      }
      onClose();
    } catch (error) {
      setServerError(resolveApiErrorMessage(error, 'Erro ao salvar cartão.'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={(_ev, data) => !data.open && onClose()}>
      <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.dialogCompact)}>
        <DialogBody>
          <DialogTitle
            action={<Button appearance="subtle" aria-label="Fechar" icon={<DismissRegular />} onClick={onClose} />}
          >
            {editingCard ? 'Editar Cartão de Crédito' : 'Novo Cartão de Crédito'}
          </DialogTitle>
          <DialogContent>
            <form id="credit-card-form" className={sharedStyles.formGrid} onSubmit={(ev) => void onSubmit(ev)}>
              {serverError ? (
                <MessageBar intent="error">
                  <MessageBarBody>{serverError}</MessageBarBody>
                </MessageBar>
              ) : null}

              <Controller
                control={form.control}
                name="brand"
                render={({ field }) => (
                  <Field label="Bandeira" required>
                    <Dropdown
                      className={sharedStyles.fullWidthControl}
                      value={CARD_BRAND_LABELS[field.value]}
                      selectedOptions={[field.value]}
                      onOptionSelect={(_ev, data) => {
                        if (data.optionValue) {
                          field.onChange(data.optionValue as CardBrand);
                        }
                      }}
                    >
                      {CARD_BRANDS.map((itemBrand) => (
                        <Option key={itemBrand} value={itemBrand} text={CARD_BRAND_LABELS[itemBrand]}>
                          <span className={styles.optionRow}>
                            <CardBrandLogo brand={itemBrand} size={20} />
                            <span>{CARD_BRAND_LABELS[itemBrand]}</span>
                          </span>
                        </Option>
                      ))}
                    </Dropdown>
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field
                    label="Nome do cartão"
                    required
                    validationState={fieldState.error ? 'error' : undefined}
                    validationMessage={fieldState.error?.message}
                  >
                    <Input
                      className={sharedStyles.fullWidthControl}
                      contentBefore={<PaymentRegular />}
                      value={field.value}
                      onChange={(_ev, data) => field.onChange(data.value)}
                      onBlur={field.onBlur}
                      placeholder="Ex.: Nubank Ultravioleta"
                    />
                  </Field>
                )}
              />

              <div className={sharedStyles.twoColGrid}>
                <Controller
                  control={form.control}
                  name="closingDay"
                  render={({ field, fieldState }) => (
                    <Field
                      label="Dia de fechamento"
                      required
                      validationState={fieldState.error ? 'error' : undefined}
                      validationMessage={fieldState.error?.message}
                    >
                      <Input
                        className={sharedStyles.fullWidthControl}
                        type="number"
                        min={1}
                        max={31}
                        contentBefore={<CalendarRegular />}
                        value={field.value}
                        onChange={(_ev, data) => field.onChange(data.value)}
                      />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="dueDay"
                  render={({ field, fieldState }) => (
                    <Field
                      label="Dia de vencimento"
                      required
                      validationState={fieldState.error ? 'error' : undefined}
                      validationMessage={fieldState.error?.message}
                    >
                      <Input
                        className={sharedStyles.fullWidthControl}
                        type="number"
                        min={1}
                        max={31}
                        contentBefore={<CalendarRegular />}
                        value={field.value}
                        onChange={(_ev, data) => field.onChange(data.value)}
                      />
                    </Field>
                  )}
                />
              </div>
            </form>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              appearance="primary"
              type="submit"
              form="credit-card-form"
              icon={<CheckmarkRegular />}
              disabled={isSaving}
            >
              {isSaving ? 'Salvando...' : 'Salvar cartão'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
