import { Button } from '@fluentui/react-components';
import { HomeRegular } from '@fluentui/react-icons';
import { useNavigate } from 'react-router';
import { EmptyState, PageHeader, SectionCard } from '../../shared/ui/index.js';

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <>
      <PageHeader
        title="Página não encontrada"
        subtitle="O endereço acessado não existe ou foi movido no Bianchi Finance."
      />
      <SectionCard title="Erro 404">
        <EmptyState
          message="Verifique o endereço digitado ou retorne ao painel principal para continuar navegando."
          action={
            <Button appearance="primary" icon={<HomeRegular />} onClick={() => navigate('/')}>
              Voltar ao início
            </Button>
          }
        />
      </SectionCard>
    </>
  );
}
