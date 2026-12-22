SELECT 'CREATE DATABASE bianchi_finance_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'bianchi_finance_test')\gexec
