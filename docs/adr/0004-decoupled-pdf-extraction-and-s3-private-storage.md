# 0004 — Decoupled PDF Extraction and S3-Compatible Private Document Storage

Decidimos isolar completamente a extração de PDFs atrás de uma interface de domínio (`DocumentExtractorPort`) — começando na Fatia M2 com um **extrator determinístico local** para PDFs com texto selecionável em execução síncrona com `Import Batch` stateful — e isolar o armazenamento privado de documentos atrás de `FileStoragePort` usando protocolo **S3** (**MinIO** no Docker local e qualquer storage compatível com S3 em produção), sem URLs públicas e com download estritamente autenticado pelo Backend.

## Considered Options

- **Acoplar parsing de PDF diretamente aos serviços financeiros (descartada):** dificultaria trocar o extrator no futuro (por OCR ou serviço externo) e misturaria regras de layout de bancos com regras financeiras.
- **Enviar PDFs financeiros para APIs externas de IA desde o início (descartada):** introduz risco de privacidade para dados bancários sensíveis, custo variável e dependência proprietária sem necessidade comprovada para PDFs com texto selecionável.
- **Adicionar Redis/RabbitMQ desde a M1/M2 (descartada):** complexidade operacional prematura; caso surja demanda por OCR pesado no futuro, o `Import Batch` já stateful permite plugar uma fila leve baseada no próprio PostgreSQL (ex.: `pg-boss`).

## Consequences

- O domínio financeiro (`Ledger & Accounts`) só recebe candidatos padronizados após revisão humana no `Import Batch`, permanecendo 100% independente do mecanismo de extração.
- PDFs permanecem privados ao `owner_user_id` (armazenados por chave UUID, validados por tamanho/MIME/`%PDF-` e indexados por hash `SHA-256` para detectar reenvios), podendo ser excluídos fisicamente sem afetar transações já confirmadas.
