-- US-65 CA15 / T65-1. Ejecutar tras las migraciones en una base aislada.
-- No añade ni cambia datos del proyecto compartido.
BEGIN;
DO $tests$
DECLARE
    campo TEXT;
    indice TEXT;
BEGIN
    FOREACH campo IN ARRAY ARRAY['centro_comprador_id', 'centro_vendedor_id'] LOOP
        SELECT pg_get_indexdef(i.indexrelid) INTO indice
        FROM pg_index i
        WHERE i.indrelid = 'public.conversaciones'::regclass
          AND i.indisvalid AND NOT i.indisunique AND i.indpred IS NULL
          AND i.indnatts = 2
          AND pg_get_indexdef(i.indexrelid, 1, TRUE) = campo
          AND pg_get_indexdef(i.indexrelid, 2, TRUE) LIKE 'ultimo_mensaje_en%';
        IF indice IS NULL THEN
            RAISE EXCEPTION 'US-65 CA15: falta el indice por % y ultimo_mensaje_en', campo;
        END IF;
    END LOOP;

    FOREACH campo IN ARRAY ARRAY['leida_hasta_comprador', 'leida_hasta_vendedor'] LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_attribute
            WHERE attrelid = 'public.conversaciones'::regclass AND attname = campo
              AND atttypid = 'timestamptz'::regtype AND NOT attnotnull AND NOT attisdropped
        ) THEN
            RAISE EXCEPTION 'US-65 CA15: falta la marca nullable timestamptz % de T28-1', campo;
        END IF;
    END LOOP;
END;
$tests$;
ROLLBACK;
